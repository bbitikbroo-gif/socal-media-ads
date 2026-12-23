import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'titanx-'));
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

test('authentication and role permissions are enforced', async () => {
  assert.equal((await call(null, 'GET', '/projects')).status, 401);
  assert.equal((await call(creative, 'GET', '/admin')).status, 403);
  assert.equal((await call(creative, 'PUT', '/integrations/openai', { apiKey: 'x' })).status, 403);
  assert.equal((await call(reviewer, 'POST', '/projects', { name: 'x' })).status, 403);
});

test('project access is isolated between creative users', async () => {
  const p = (await call(owner, 'POST', '/projects', { name: 'Private' })).data;
  assert.equal((await call(creative, 'GET', `/projects/${p.id}/gate`)).status, 403);
  assert.ok(!(await call(creative, 'GET', '/projects')).data.some((x) => x.id === p.id));
});

test('credentials are encrypted at rest and never returned', async () => {
  await call(owner, 'PUT', '/integrations/openai', { apiKey: 'sk-test-SECRET' });
  assert.ok(!JSON.stringify((await call(owner, 'GET', '/integrations')).data).includes('SECRET'));
  assert.ok(!JSON.stringify((await call(owner, 'GET', '/admin/export')).data).includes('SECRET'));
  const { db } = await import('../server/db.js');
  assert.ok(!JSON.stringify(db.prepare("SELECT data FROM records WHERE type='integration'").all()).includes('SECRET'));
});

test('paid AI calls need approval and a connected model', async () => {
  const p = (await call(creative, 'POST', '/projects', { name: 'AI', brief: 'b' })).data;
  const r = await call(creative, 'POST', '/ai/image', { projectId: p.id, prompt: 'x', provider: 'openai', model: 'gpt-image-1' });
  assert.equal(r.status, 409); assert.match(r.data.error, /approval/);
  const r2 = await call(creative, 'POST', '/ai/image', { projectId: p.id, prompt: 'x', provider: 'openai', model: 'gpt-image-1', approvePaid: true });
  assert.match(r2.data.error, /NOT CONNECTED/);
});

test('workflow stops at the jurisdiction gate for a prohibited country and never exports', async () => {
  const p = (await call(creative, 'POST', '/projects', { name: 'BD bet', brief: 'b', category: 'gambling', country: 'BD', platforms: ['facebook'], operatorName: 'Acme', copy: { headline: 'Bet now', disclosure: '18+ gamble responsibly' } })).data;
  const run = (await call(creative, 'POST', '/runs', { workflowId: 'wf_default', projectId: p.id })).data;
  const done = await wait(creative, run.id);
  assert.equal(done.status, 'blocked'); assert.match(done.reason, /prohibited in Bangladesh/i);
  assert.equal(done.nodes.n1, 'blocked'); assert.equal(done.nodes.n8, 'cancelled');
  assert.equal((await call(creative, 'POST', `/projects/${p.id}/export-copy`, {})).status, 403);
  assert.equal((await call(owner, 'POST', '/compliance/jurisdictions', { code: 'BD', name: 'x', status: 'licensed', sourceUrl: 'https://x.example' })).status, 409);
  assert.equal((await call(owner, 'DELETE', '/compliance/jurisdictions/jur_BD')).status, 403);
});

test('a passing parallel branch cannot bypass a failed gate', async () => {
  const p = (await call(owner, 'POST', '/projects', { name: 'par', brief: 'b', category: 'gambling', country: 'BD' })).data;
  const n = (id, type) => ({ id, type, position: { x: 0, y: 0 }, data: { label: id, config: {} } });
  const e = (s, t) => ({ id: s + t, source: s, target: t });
  const graph = { nodes: [n('a', 'input'), n('gate', 'jurisdiction'), n('mid', 'output'), n('ok', 'output'), n('end', 'output')], edges: [e('a', 'gate'), e('gate', 'mid'), e('a', 'ok'), e('mid', 'end'), e('ok', 'end')] };
  const w = (await call(owner, 'POST', '/workflows', { name: 'par', graph })).data;
  const r = await wait(owner, (await call(owner, 'POST', '/runs', { workflowId: w.id, projectId: p.id })).data.id);
  assert.equal(r.status, 'blocked'); assert.equal(r.nodes.end, 'cancelled');
  assert.equal((await call(owner, 'POST', '/workflows', { name: 'cycle', graph: { nodes: graph.nodes, edges: [e('a', 'gate'), e('gate', 'a')] } })).status, 400);
});

test('human approval resumes the workflow, and editing afterwards revokes export', async () => {
  const p = (await call(creative, 'POST', '/projects', { name: 'Tea', brief: 'Sell tea', copy: { headline: 'Fresh tea', body: 'Grown in Sylhet' } })).data;
  const wfs = (await call(creative, 'GET', '/workflows')).data;
  const w = (await call(creative, 'POST', '/workflows', { name: 'img', graph: wfs.templates.find((t) => t.key === 'image_ad').graph })).data;
  let run = await wait(creative, (await call(creative, 'POST', '/runs', { workflowId: w.id, projectId: p.id })).data.id);
  assert.equal(run.status, 'waiting_approval');
  assert.equal((await call(owner, 'GET', '/exports')).data.filter((x) => x.projectId === p.id).length, 0);
  const review = (await call(reviewer, 'GET', '/reviews')).data.find((r) => r.runId === run.id);
  assert.equal((await call(creative, 'POST', `/reviews/${review.id}/decide`, { decision: 'approved' })).status, 403);
  assert.equal((await call(reviewer, 'POST', `/reviews/${review.id}/decide`, { decision: 'approved' })).status, 200);
  run = await wait(creative, run.id);
  assert.equal(run.status, 'succeeded', run.reason);
  assert.equal((await call(owner, 'GET', '/exports')).data.filter((x) => x.projectId === p.id).length, 1);
});

test('regulated export: separation of duties, version-bound approval, emergency stop', async () => {
  const { put } = await import('../server/db.js');
  const at = new Date().toISOString();
  put('jurisdiction', { id: 'jur_ZZ', code: 'ZZ', name: 'Testland', status: 'licensed', minAge: 18, sourceUrl: 'https://gov.example', verifiedAt: at });
  put('license', { id: 'lic_t', status: 'verified', operator: 'Acme', jurisdiction: 'ZZ', expires: '2099-01-01' });
  put('authorization', { status: 'verified', operator: 'Acme', jurisdiction: 'ZZ', platform: 'google_ads', expires: '2099-01-01' });
  put('policy', { id: 'pol_google_ads', platform: 'google_ads', status: 'verified', verifiedAt: at, title: 't', url: 'https://x.example' });
  put('audit_report', { url: 'https://acme.example', checks: [] });
  const p = (await call(owner, 'POST', '/projects', { name: 'Reg', brief: 'b', category: 'gambling', country: 'ZZ', platforms: ['google_ads'], targetMinAge: 18, operatorName: 'Acme', licenseId: 'lic_t', landingUrl: 'https://acme.example', copy: { headline: 'Acme sportsbook', disclosure: '18+ Gamble responsibly' } })).data;
  const c = (await call(owner, 'POST', '/creatives', { projectId: p.id, kind: 'image', doc: { layers: [] } })).data;
  const exp = () => call(owner, 'POST', '/exports', form({ projectId: p.id, creativeId: c.id }));
  assert.equal((await exp()).status, 403);
  const review = (await call(owner, 'POST', `/projects/${p.id}/submit`, { creativeId: c.id })).data;
  assert.equal((await call(owner, 'POST', `/reviews/${review.id}/decide`, { decision: 'approved' })).status, 403);
  assert.equal((await call(reviewer, 'POST', `/reviews/${review.id}/decide`, { decision: 'approved' })).status, 200);
  assert.equal((await exp()).status, 200);
  assert.equal((await call(owner, 'POST', '/exports', form({ projectId: p.id }))).status, 400, 'media cannot piggyback on a copy-only approval');
  await call(owner, 'PUT', '/admin/settings', { emergencyStop: true });
  assert.equal((await exp()).status, 403);
  assert.equal((await call(owner, 'POST', '/runs', { workflowId: 'wf_default', projectId: p.id })).status, 423);
  await call(owner, 'PUT', '/admin/settings', { emergencyStop: false });
  await call(owner, 'PUT', `/creatives/${c.id}`, { doc: { layers: [{ type: 'text', text: 'New offer' }] } });
  assert.equal((await exp()).status, 403, 'edit must invalidate approval');
});

test('uploads are validated by content; media needs its token', async () => {
  const bad = await call(owner, 'POST', '/assets', form({}, new Blob(['<svg onload=alert(1)>'], { type: 'image/png' })));
  assert.equal(bad.status, 400);
  const a = (await call(owner, 'POST', '/assets', form({}))).data;
  assert.equal((await fetch(`${base}/media/${a.id}?t=nope`)).status, 404);
  assert.equal((await fetch(`${base}/media/${a.id}?t=${a.token}`)).status, 200);
});

test('audit chain verifies and detects tampering', async () => {
  const { db, verifyAudit } = await import('../server/db.js');
  assert.equal(verifyAudit().ok, true);
  db.prepare("UPDATE audit SET actor='mallory' WHERE seq=2").run();
  assert.equal(verifyAudit().ok, false);
});
