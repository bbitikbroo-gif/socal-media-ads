// Domain services shared by routes and the workflow engine. All gates live here (server side).
import fs from 'node:fs';
import path from 'node:path';
import { DATA, list, get, put, audit, sha, settings, freeOnly } from './db.js';
import { evaluate } from './compliance.js';
import { auditLanding } from './auditor.js';
import { generateText } from './providers.js';

export const bus = new Set();
export const emit = (type, data = {}) => { for (const send of bus) send({ type, ...data }); };
export class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
export const need = (v, msg = 'Not found', status = 404) => { if (!v) throw new HttpError(status, msg); return v; };

export function creativeTexts(projectId, creativeId) {
  const cs = list('creative').filter((c) => c.projectId === projectId && (!creativeId || c.id === creativeId));
  return cs.flatMap((c) => [...(c.doc.layers || []).map((l) => l.text), ...(c.doc.scenes || []).flatMap((s) => [s.title, s.caption, s.tagline, s.voiceover]), ...(c.doc.subtitles || []).map((s) => s.text), c.doc.intro, c.doc.outro]).filter(Boolean);
}
export const translationsFor = (projectId) => list('translation').filter((t) => t.projectId === projectId);

export function evaluateProject(projectId, { creativeId, skip = [] } = {}) {
  const project = need(get('project', projectId), 'Project not found');
  return evaluate({
    project, texts: creativeTexts(projectId, creativeId), translations: translationsFor(projectId),
    jurisdictions: list('jurisdiction'), licenses: list('license'), authorizations: list('authorization'),
    policies: list('policy'), audits: list('audit_report'), skip: new Set(skip),
  });
}

// Approvals are bound to this hash: any change to the ad, its targeting, or a referenced file invalidates them.
export function contentHash(projectId, creativeId) {
  const p = need(get('project', projectId), 'Project not found');
  const fields = ['name', 'brief', 'category', 'country', 'region', 'platforms', 'targetMinAge', 'operatorName', 'licenseId', 'landingUrl', 'copy', 'promoTerms'];
  const creative = creativeId ? need(get('creative', creativeId), 'Creative not found') : null;
  if (creative && creative.projectId !== projectId) throw new HttpError(400, 'Creative belongs to another project');
  const tr = translationsFor(projectId).map((t) => [t.lang, t.headline, t.body, t.cta, t.disclosure]).sort();
  return sha(JSON.stringify([fields.map((k) => p[k] ?? null), creative?.doc ?? null, tr]));
}

export function exportGate(projectId, creativeId) {
  const ev = evaluateProject(projectId, { creativeId });
  const hash = contentHash(projectId, creativeId);
  const approval = list('review').find((r) => r.projectId === projectId && (r.creativeId || null) === (creativeId || null) && r.hash === hash && r.status === 'approved');
  const reasons = [];
  if (settings().emergencyStop) reasons.push('Emergency stop is active.');
  if (!ev.eligible) reasons.push(`Compliance status is "${ev.status}".`);
  const doc = creativeId ? get('creative', creativeId)?.doc : null;
  for (const t of doc?.audio || []) if (!get('asset', t.assetId)?.license?.trim()) reasons.push(`Audio "${get('asset', t.assetId)?.name || t.assetId}" has no recorded licence.`);
  if (ev.regulated && !approval) reasons.push('Regulated material needs human approval of this exact version.');
  return { allowed: reasons.length === 0, reasons, evaluation: ev, approval: approval || null, hash };
}

export function requestReview(projectId, creativeId, user, extra = {}) {
  const ev = evaluateProject(projectId, { creativeId });
  if (!ev.eligible) throw new HttpError(409, `Cannot submit for review: ${ev.status}. ${ev.findings[0]?.message || ''}`);
  const hash = contentHash(projectId, creativeId);
  const open = list('review').find((r) => r.projectId === projectId && r.hash === hash && (r.creativeId || null) === (creativeId || null) && r.status === 'pending' && r.runId === extra.runId);
  if (open) return open;
  const review = put('review', { projectId, creativeId: creativeId || null, hash, status: 'pending', requestedBy: user.id, requestedByName: user.name, evaluation: ev, ...extra });
  audit(user.email, 'review.request', review.id, projectId);
  emit('review');
  return review;
}

export async function runAudit(url, projectId, user) {
  const project = projectId ? get('project', projectId) : null;
  const result = await auditLanding(url, project);
  const saved = put('audit_report', { ...result, projectId: projectId || null, by: user.name });
  audit(user.email, 'landing.audit', saved.id, url);
  emit('audit');
  return saved;
}

export async function runAgent(key, { projectId, prompt = '', user, approved }) {
  const agent = need(get('agent', 'agent_' + key), 'Unknown agent');
  const project = projectId ? need(get('project', projectId), 'Project not found') : null;
  const log = (status, output, error = '') => { put('execution', { agentId: agent.id, agentName: agent.name, projectId: projectId || null, userId: user.id, restricted: ['security', 'integration'].includes(key), input: String(prompt).slice(0, 300), status, output: String(output || '').slice(0, 6000), error, by: user.name }); emit('execution'); };
  try {
    if (settings().emergencyStop) throw new HttpError(423, 'Emergency stop is active');
    if (!agent.enabled) throw new HttpError(409, `${agent.name} is disabled`);
    let output;
    const { runLocal, ADMIN_AGENTS, isAdmin, sees } = await import('./agents.js');
    if (ADMIN_AGENTS.includes(key) && !isAdmin(user)) throw new HttpError(403, `${agent.name} is restricted to administrators`);
    if (project && !sees(user, project)) throw new HttpError(403, 'No access to this project');
    // A provider model is used only when one is assigned, FREE ONLY is off and this call was approved. Otherwise the local tool runs.
    if (agent.engine !== 'text' || !agent.provider || freeOnly() || !approved) output = await runLocal(key, { project, user, prompt });
    else {
      const month = new Date().toISOString().slice(0, 7);
      if (list('usage').filter((u) => u.agentId === agent.id && u.created.startsWith(month)).length >= agent.monthlyCallLimit) throw new HttpError(429, 'Agent monthly call budget reached');
      if (project?.category === 'gambling' && !evaluateProject(projectId, { skip: ['landing', 'translations'] }).findings.every((x) => !['prohibited', 'authorization', 'unverified'].includes(x.severity)))
        throw new HttpError(403, 'Regulated creative generation is locked until jurisdiction, licence, platform authorization and policy are verified.');
      const system = `${agent.instructions}\nRules: advertising must be truthful. No guaranteed outcomes, income promises, loss recovery, youth appeal, fake testimonials, or disguising gambling.`;
      const input = `${project ? `Project: ${project.name}\nBrief: ${project.brief}\nCategory: ${project.category}\nCountry: ${project.country}\nCurrent copy: ${JSON.stringify(project.copy || {})}\n` : ''}${prompt}`;
      let attempt = 0;
      for (;;) {
        try { output = await generateText({ provider: agent.provider, model: agent.model, user, agentId: agent.id, approved }, system, input, agent.maxTokens); break; }
        catch (e) { if (attempt++ >= agent.retries || /NOT CONNECTED|approval|limit|Emergency/.test(e.message)) throw e; }
      }
    }
    log('succeeded', output);
    return output;
  } catch (e) { log('failed', '', e.message); throw e; }
}
export const countBy = (arr, k) => arr.reduce((m, x) => ((m[x[k]] = (m[x[k]] || 0) + 1), m), {});

export function saveExport({ projectId, creativeId, filename, buffer, user, kind, meta = {} }) {
  const gate = exportGate(projectId, creativeId);
  if (!gate.allowed) { audit(user.email, 'export.blocked', projectId, gate.reasons.join(' ')); throw new HttpError(403, 'Export blocked. ' + gate.reasons.join(' ')); }
  const safe = filename.replace(/[^\w.-]+/g, '_').slice(-80);
  const rec = put('export', { projectId, creativeId: creativeId || null, kind, filename: safe, size: buffer.length, sha256: sha(buffer), hash: gate.hash, approvalId: gate.approval?.id || null, by: user.name, ...meta });
  fs.writeFileSync(path.join(DATA, 'exports', rec.id), buffer);
  audit(user.email, 'export.create', rec.id, `${safe} ${rec.sha256}`);
  emit('export');
  return rec;
}

export function copyPack(projectId) {
  const p = get('project', projectId);
  return JSON.stringify({ project: p.name, country: p.country, platforms: p.platforms, minimumAge: p.targetMinAge, copy: p.copy, promoTerms: p.promoTerms, landingUrl: p.landingUrl, translations: translationsFor(projectId).map(({ lang, headline, body, cta, disclosure, status }) => ({ lang, headline, body, cta, disclosure, status })), notice: 'Internal approval is not platform approval.' }, null, 2);
}
