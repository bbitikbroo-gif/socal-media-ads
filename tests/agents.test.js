import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'titanx-agents-'));
process.env.TITANX_DATA = dir;
let base, server, owner, creative, reviewer;
const call = async (token, method, url, body) => {
  const form = body instanceof FormData;
  const r = await fetch(base + '/api' + url, { method, headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...(body && !form ? { 'content-type': 'application/json' } : {}) }, body: body && (form ? body : JSON.stringify(body)) });
  return { status: r.status, data: await r.json().catch(() => null) };
};
const wait = async (token, runId) => { for (let i = 0; i < 100; i++) { const r = (await call(token, 'GET', '/workflows')).data.runs.find((x) => x.id === runId); if (r.status !== 'running') return r; await new Promise((s) => setTimeout(s, 40)); } throw new Error('run timeout'); };
const png = () => new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')], { type: 'image/png' });
const form = (extra, blob = png()) => { const f = new FormData(); for (const [k, v] of Object.entries(extra)) f.append(k, v); f.append('file', blob, 'a.png'); return f; };

before(async () => {
  const { app } = await import('../server/app.js');
  server = app.listen(0); base = `http://127.0.0.1:${server.address().port}`;
  const code = fs.readFileSync(path.join(dir, 'SETUP_CODE.txt'), 'utf8');
  assert.equal((await call(null, 'POST', '/setup', { code: 'wrong', email: 'o@x.io', password: 'password-123' })).status, 403);
  owner = (await call(null, 'POST', '/setup', { code, name: 'Owner', email: 'o@x.io', password: 'password-123' })).data.token;
  for (const role of ['creative', 'reviewer']) assert.equal((await call(owner, 'POST', '/users', { name: role, email: role + '@x.io', password: 'password-123', role })).status, 200);
  creative = (await call(null, 'POST', '/login', { email: 'creative@x.io', password: 'password-123' })).data.token;
  reviewer = (await call(null, 'POST', '/login', { email: 'reviewer@x.io', password: 'password-123' })).data.token;
});
after(() => { server.closeAllConnections(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const KEYS = ['orchestrator', 'creative_director', 'image', 'video', 'motion', 'voice', 'writer', 'translator', 'policy', 'legal', 'license', 'rg', 'landing', 'compliance', 'review', 'rejection', 'export', 'integration', 'security', 'analytics'];
const run = (token, key, body = {}) => call(token, 'POST', `/agents/${key}/run`, body);
let project;

test('all 20 agents run a local tool, record history and never touch the network or usage', async () => {
  project = (await call(creative, 'POST', '/projects', { name: 'Green Tea', brief: 'Loose leaf tea from Sylhet.', category: 'general', country: 'BD', platforms: ['facebook'], copy: { headline: 'Fresh tea', cta: 'Learn more' } })).data;
  const listed = (await call(owner, 'GET', '/agents')).data.agents.map((a) => a.key).sort();
  assert.deepEqual(listed, [...KEYS].sort());
  for (const key of KEYS) {
    const r = await run(owner, key, { projectId: project.id });
    assert.equal(r.status, 200, `${key}: ${r.data?.error}`);
    assert.match(r.data.output, /^LOCAL DETERMINISTIC TOOL/, key);
  }
  const { list } = await import('../server/db.js');
  assert.equal(list('usage').length, 0);
  assert.equal(list('execution').filter((x) => x.status === 'succeeded').length, 20);
  assert.equal(list('translation').length, 0, 'translator must not create translations');
});

test('agent roles and project scoping are enforced by the server', async () => {
  assert.equal((await run(null, 'analytics')).status, 401);
  for (const key of ['security', 'integration']) assert.equal((await run(creative, key)).status, 403);
  const hidden = (await call(owner, 'POST', '/projects', { name: 'Owner secret' })).data;
  assert.equal((await run(creative, 'compliance', { projectId: hidden.id })).status, 403);
  await run(owner, 'analytics');
  const seen = (await call(creative, 'GET', '/agents')).data.executions;
  assert.ok(seen.length && seen.every((x) => !x.restricted && x.projectId !== hidden.id));
  assert.ok(seen.every((x) => x.projectId || x.by === 'creative'));
  assert.equal((await run(reviewer, 'compliance', { projectId: project.id })).status, 200);
  assert.equal((await run(reviewer, 'writer', { projectId: project.id, approvePaid: true })).status, 403);
  assert.equal((await run(creative, 'writer')).status, 400);
  assert.equal((await call(creative, 'PUT', '/agents/agt_writer', { enabled: false })).status, 403);
});

test('gates hold: locked gambling creative tools, no auto approval, disabled agent', async () => {
  const bet = (await call(creative, 'POST', '/projects', { name: 'Bet', brief: 'b', category: 'gambling', country: 'BD', platforms: ['facebook'] })).data;
  for (const key of ['writer', 'video', 'motion', 'creative_director']) assert.equal((await run(creative, key, { projectId: bet.id })).status, 403, key);
  assert.match((await run(creative, 'legal', { projectId: bet.id })).data.output, /prohibited/i);
  const { list } = await import('../server/db.js');
  const before = list('review').length;
  await run(owner, 'review'); await run(owner, 'export');
  assert.equal(list('review').length, before);
  const a = (await call(owner, 'GET', '/agents')).data.agents.find((x) => x.key === 'writer');
  assert.equal((await call(owner, 'PUT', '/agents/' + a.id, { enabled: false })).status, 200);
  assert.equal((await run(owner, 'writer', { projectId: project.id })).status, 409);
  await call(owner, 'PUT', '/agents/' + a.id, { enabled: true });
});

test('every workflow template finishes or stops at a gate without crashing', async () => {
  const { templates } = (await call(owner, 'GET', '/workflows')).data;
  const { TEMPLATES } = await import('../server/seed.js');
  assert.equal(templates.length, TEMPLATES.length);
  const flows = [];
  for (const t of TEMPLATES) {
    const [id, name, graph] = Array.isArray(t) ? [t[0], t[1], t[3]] : [t.key, t.name, t.graph];
    const made = await call(owner, 'POST', '/workflows', { name, graph });
    assert.equal(made.status, 200, id + ': ' + made.data?.error);
    flows.push({ ...made.data, key: id });
  }
  const summary = [];
  for (const w of flows) {
    const started = (await call(owner, 'POST', '/runs', { workflowId: w.id, projectId: project.id })).data;
    let r;
    for (let i = 0; i < 100; i++) { r = (await call(owner, 'GET', '/workflows')).data.runs.find((x) => x.id === started.id); if (r.status !== 'running') break; await new Promise((s) => setTimeout(s, 40)); }
    summary.push(`${w.key}=${r.status}${r.reason ? ' (' + r.reason.slice(0, 90) + ')' : ''}`);
    assert.notEqual(r.status, 'failed', w.key + ': ' + r.reason);
    assert.notEqual(r.status, 'running', w.key);
  }
  console.log(summary.join('\n'));
});
