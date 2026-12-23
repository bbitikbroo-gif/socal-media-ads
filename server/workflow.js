// DAG executor: parallel branches, conditions, retries, error branches, human pause/resume, emergency stop.
import { get, put, audit, settings, list, freeOnly } from './db.js';
import { evaluateProject, requestReview, runAudit, runAgent, saveExport, copyPack, exportGate, emit, HttpError } from './core.js';
import { safeFetch } from './net.js';
import { credentials } from './providers.js';

export const NODE_TYPES = ['input', 'jurisdiction', 'license', 'platform_auth', 'generate', 'policy', 'landing', 'approval', 'export', 'condition', 'api', 'webhook', 'output'];
const GATES = new Set(['jurisdiction', 'license', 'platform_auth', 'policy', 'landing', 'approval', 'export']);
class Blocked extends Error {}
class Pause extends Error {}

export function validateGraph(graph) {
  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges) || !graph.nodes.length || graph.nodes.length > 100) throw new HttpError(400, 'Workflow needs 1–100 nodes');
  const ids = new Set(graph.nodes.map((n) => n.id));
  if (ids.size !== graph.nodes.length) throw new HttpError(400, 'Duplicate node ids');
  for (const n of graph.nodes) if (!NODE_TYPES.includes(n.type)) throw new HttpError(400, `Unknown node type: ${n.type}`);
  for (const e of graph.edges) if (!ids.has(e.source) || !ids.has(e.target)) throw new HttpError(400, 'Edge references a missing node');
  const seen = {};
  const visit = (id) => {
    if (seen[id] === 1) throw new HttpError(400, 'Workflow contains a cycle. Use node retries instead of loops.');
    if (seen[id]) return;
    seen[id] = 1;
    graph.edges.filter((e) => e.source === id).forEach((e) => visit(e.target));
    seen[id] = 2;
  };
  graph.nodes.forEach((n) => visit(n.id));
}

const pick = (ev, codes) => ev.findings.filter((f) => codes.includes(f.code) && f.severity !== 'info');
const fail = (items) => { if (items.length) throw new Blocked(items.map((i) => i.message).join(' ')); };

async function execNode(node, run, user) {
  const cfg = node.data?.config || {};
  const pid = run.projectId;
  const project = get('project', pid);
  switch (node.type) {
    case 'input':
      if (!project.brief?.trim()) throw new Blocked('Project brief is empty.');
      return `Brief loaded for "${project.name}" (${project.category}).`;
    case 'jurisdiction': fail(pick(evaluateProject(pid), ['NO_COUNTRY', 'JURISDICTION', 'JURISDICTION_STALE', 'REGION', 'AGE', 'DISGUISED'])); return 'Jurisdiction check passed.';
    case 'license': fail(pick(evaluateProject(pid), ['OPERATOR', 'LICENSE'])); return project.category === 'gambling' ? 'Verified licence matched.' : 'Not a gambling operator ad; licence not required.';
    case 'platform_auth': fail(pick(evaluateProject(pid), ['NO_PLATFORM', 'PLATFORM_AUTH'])); return project.category === 'gambling' ? 'Platform authorizations matched.' : 'Restricted-category authorization not required.';
    case 'generate': {
      const agent = get('agent', 'agent_' + (cfg.agent || 'writer'));
      if (project.category === 'gambling' && evaluateProject(pid, { skip: ['landing', 'translations'] }).findings.some((f) => ['prohibited', 'authorization', 'unverified'].includes(f.severity))) throw new Blocked('Regulated creative generation is locked until eligibility and authorization are verified.');
      if (agent?.engine === 'text' && agent.provider && run.approvePaid && !freeOnly()) return await runAgent(agent.key, { projectId: pid, prompt: cfg.prompt || `Produce your deliverable (${node.data.label}).`, user, approved: true });
      if (['security', 'integration'].includes(agent?.key)) throw new Blocked(`${agent.name} is admin-only and cannot run inside a project workflow.`);
      if (agent?.engine === 'rules') return await runAgent(agent.key, { projectId: pid, user });
      // Local tools: storyboards and concepts are real outputs; a writer or translator skeleton never replaces human copy.
      if (agent && ['video', 'motion', 'creative_director', 'image', 'voice'].includes(agent.key)) return await runAgent(agent.key, { projectId: pid, user });
      if (agent && project.copy?.headline) { await runAgent(agent.key, { projectId: pid, user }); return 'Local worksheet saved to agent history. Continuing with the human-written copy on the project (no AI call).'; }
      if (agent) await runAgent(agent.key, { projectId: pid, user });
      throw new Error(`NOT CONNECTED: no AI writer is available${agent ? ' (a local worksheet is in AI Agents history)' : ''}. Write the copy on the project, then run again.`);
    }
    case 'policy': {
      const ev = evaluateProject(pid, { skip: ['landing'] });
      if (!ev.eligible) throw new Blocked(`${ev.status}: ${ev.findings.filter((f) => f.severity !== 'info').map((f) => f.message).join(' ')}`);
      return `Policy inspection: ${ev.status}. ${ev.findings.length} advisory note(s).`;
    }
    case 'landing': {
      if (!project.landingUrl) { if (project.category === 'gambling') throw new Blocked('No destination URL.'); return 'No destination URL; skipped.'; }
      const a = await runAudit(project.landingUrl, pid, user);
      const bad = a.checks.filter((c) => c.result === 'fail' && (project.category === 'gambling' ? c.critical : c.always));
      if (bad.length) throw new Blocked('Landing page failed: ' + bad.map((c) => c.label).join(', '));
      return `Landing page audit: ${a.passed} passed, ${a.failed} non-blocking failures.`;
    }
    case 'approval': {
      const prior = run.reviewIds?.[node.id] && get('review', run.reviewIds[node.id]);
      if (prior?.status === 'approved') {
        if (!exportGate(pid, run.creativeId).allowed && project.category !== 'general') throw new Blocked('Content or compliance facts changed after approval. Run again.');
        return `Approved by ${prior.decidedByName}.`;
      }
      if (prior?.status === 'rejected') throw new Blocked(`Rejected by ${prior.decidedByName}: ${prior.notes}`);
      let review;
      try { review = requestReview(pid, run.creativeId, user, { runId: run.id, nodeId: node.id }); } catch (e) { throw new Blocked(e.message); }
      run.reviewIds = { ...run.reviewIds, [node.id]: review.id };
      throw new Pause('Waiting for human approval.');
    }
    case 'export': {
      try {
        const rec = saveExport({ projectId: pid, creativeId: run.creativeId, filename: `${project.name}-copy-pack.json`, buffer: Buffer.from(copyPack(pid)), user, kind: 'copy-pack' });
        return `Exported ${rec.filename}.`;
      } catch (e) { throw new Blocked(e.message); }
    }
    case 'condition': {
      const value = cfg.field === 'status' ? evaluateProject(pid).status : String(project[cfg.field] ?? '');
      run.branch[node.id] = String(value).toLowerCase() === String(cfg.equals ?? '').toLowerCase() ? 'true' : 'false';
      return `${cfg.field || '(no field)'} = "${value}" → ${run.branch[node.id]} branch`;
    }
    case 'api': {
      if (freeOnly()) throw new Blocked('FREE ONLY mode: external API nodes are blocked because their price is unknown.');
      const r = await safeFetch(cfg.url || '', { maxBytes: 100000 });
      if (r.status >= 400) throw new Error(`HTTP ${r.status}`);
      return `GET ${r.url} → ${r.status}, ${r.buffer.length} bytes`;
    }
    case 'webhook': {
      if (!Object.values(run.reviewIds || {}).some((id) => get('review', id)?.status === 'approved')) throw new Blocked('External publishing requires an approved Human Approval node earlier in this run.');
      const gate = exportGate(pid, run.creativeId);
      if (!gate.allowed || !gate.approval) throw new Blocked('Publishing blocked: ' + (gate.reasons.join(' ') || 'no approval for the current version.'));
      if (freeOnly()) throw new Blocked('FREE ONLY mode: outbound publishing/webhook delivery is blocked.');
      const c = credentials('webhook');
      if (!c?.url) throw new Error('NOT CONNECTED: configure the webhook in Integrations.');
      const r = await safeFetch(c.url, { method: 'POST', headers: { 'content-type': 'application/json', ...(c.token ? { authorization: `Bearer ${c.token}` } : {}) }, body: copyPack(pid) });
      if (r.status >= 300) throw new Error(`Webhook returned HTTP ${r.status}`);
      return `Delivered to webhook (HTTP ${r.status}).`;
    }
    default: return 'Done.';
  }
}

export async function advance(runId, user) {
  const run = get('run', runId);
  if (!run || run.busy || !['running', 'waiting_approval'].includes(run.status)) return run;
  run.busy = true; run.status = 'running';
  for (const [nodeId, reviewId] of Object.entries(run.reviewIds || {})) if (run.nodes[nodeId] === 'waiting' && get('review', reviewId)?.status !== 'pending') delete run.nodes[nodeId];
  const { nodes, edges } = run.graph;
  const log = (nodeId, level, message) => run.logs.push({ at: new Date().toISOString(), nodeId, level, message: String(message).slice(0, 1500) });
  const save = () => { if (get('run', run.id)?.status === 'stopped') run.status = 'stopped'; put('run', run); emit('run', { id: run.id }); };
  const done = (id) => ['succeeded', 'failed', 'blocked', 'skipped', 'cancelled'].includes(run.nodes[id]);
  save();
  for (;;) {
    if (settings().emergencyStop || get('run', runId).status === 'stopped') { run.status = 'stopped'; log('', 'error', 'Run stopped.'); break; }
    const ready = [];
    let skipped = false;
    for (const node of nodes) {
      if (done(node.id) || run.nodes[node.id] === 'waiting') continue;
      const incoming = edges.filter((e) => e.target === node.id);
      if (!incoming.every((e) => done(e.source))) continue;
      const live = (e) => {
        const s = run.nodes[e.source];
        if (e.sourceHandle === 'error') return s === 'failed' || s === 'blocked';
        if (s !== 'succeeded') return false;
        return !e.sourceHandle || !['true', 'false'].includes(e.sourceHandle) || run.branch[e.source] === e.sourceHandle;
      };
      // Every non-conditional dependency must succeed: a passed sibling branch never overrides a failed gate.
      const blockedByFailure = incoming.some((e) => !live(e) && ['failed', 'blocked', 'cancelled'].includes(run.nodes[e.source]) && e.sourceHandle !== 'error');
      if (incoming.length && (blockedByFailure || !incoming.some(live))) { run.nodes[node.id] = blockedByFailure ? 'cancelled' : 'skipped'; log(node.id, 'info', `${node.data.label}: skipped`); skipped = true; }
      else ready.push(node);
    }
    if (!ready.length) { if (skipped) continue; break; }
    await Promise.all(ready.map(async (node) => {
      run.nodes[node.id] = 'running'; log(node.id, 'info', `${node.data.label}: started`); save();
      const retries = GATES.has(node.type) ? 0 : Math.min(5, Number(node.data?.config?.retries) || 0);
      for (let attempt = 0; ; attempt++) {
        try {
          const out = await execNode(node, run, user);
          run.nodes[node.id] = 'succeeded'; log(node.id, 'success', `${node.data.label}: ${out}`); break;
        } catch (e) {
          if (e instanceof Pause) { run.nodes[node.id] = 'waiting'; log(node.id, 'warn', `${node.data.label}: ${e.message}`); break; }
          if (!(e instanceof Blocked) && attempt < retries) { log(node.id, 'warn', `${node.data.label}: ${e.message} — retry ${attempt + 1}/${retries}`); await new Promise((r) => setTimeout(r, 500 * (attempt + 1))); continue; }
          run.nodes[node.id] = e instanceof Blocked ? 'blocked' : 'failed'; log(node.id, 'error', `${node.data.label}: ${e.message}`); run.reason ||= `${node.data.label}: ${e.message}`; break;
        }
      }
      save();
    }));
  }
  if (run.status === 'running') {
    const states = Object.values(run.nodes);
    run.status = states.includes('waiting') ? 'waiting_approval' : states.includes('blocked') ? 'blocked' : states.includes('failed') ? 'failed' : 'succeeded';
  }
  run.busy = false;
  if (run.status !== 'waiting_approval') audit(user.email, 'run.' + run.status, run.id, run.reason || '');
  save();
  return run;
}

export function startRun({ workflowId, projectId, creativeId, approvePaid }, user) {
  if (settings().emergencyStop) throw new HttpError(423, 'Emergency stop is active');
  const wf = get('workflow', workflowId);
  if (!wf || !get('project', projectId)) throw new HttpError(404, 'Workflow or project not found');
  validateGraph(wf.graph);
  const run = put('run', { workflowId, workflowName: wf.name, projectId, creativeId: creativeId || null, approvePaid: !!approvePaid, graph: wf.graph, status: 'running', nodes: {}, branch: {}, logs: [], reviewIds: {}, userId: user.id, by: user.name });
  audit(user.email, 'run.start', run.id, wf.name);
  advance(run.id, user).catch((e) => { const r = get('run', run.id); put('run', { ...r, status: 'failed', busy: false, reason: e.message }); });
  return run;
}

export function recoverRuns() {
  for (const r of list('run')) if (r.status === 'running') put('run', { ...r, status: 'failed', busy: false, reason: 'Server restarted during execution. Run again.' });
}
