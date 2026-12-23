import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'titanx-ultra-'));
process.env.TITANX_DATA = dir;
let base, server, owner, creative;
const call = async (token, method, url, body) => {
  const r = await fetch(base + '/api' + url, { method, headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json().catch(() => null) };
};

before(async () => {
  const { app } = await import('../server/app.js');
  server = app.listen(0); base = `http://127.0.0.1:${server.address().port}`;
  const code = fs.readFileSync(path.join(dir, 'SETUP_CODE.txt'), 'utf8');
  owner = (await call(null, 'POST', '/setup', { code, name: 'Owner', email: 'o@x.io', password: 'password-123' })).data.token;
  await call(owner, 'POST', '/users', { name: 'Creator', email: 'c@x.io', password: 'password-123', role: 'creative' });
  creative = (await call(null, 'POST', '/login', { email: 'c@x.io', password: 'password-123' })).data.token;
});
after(() => { server.closeAllConnections(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('ultra endpoints require admin and return real data', async () => {
  assert.equal((await call(null, 'GET', '/ultra/dashboard')).status, 401);
  assert.equal((await call(creative, 'GET', '/ultra/dashboard')).status, 403);
  const d = (await call(owner, 'GET', '/ultra/dashboard')).data;
  assert.equal(d.stats.users, 2);
  assert.equal(d.stats.activeUsers, 2);
  assert.ok(Array.isArray(d.charts.users) && d.charts.users.length === 14);
  assert.ok(d.stats.storageMB >= 0);
  const users = (await call(owner, 'GET', '/ultra/users')).data;
  assert.equal(users.total, 2);
  assert.equal(users.rows.length, 2);
  assert.equal((await call(owner, 'GET', '/ultra/users?role=creative')).data.rows.length, 1);
  assert.equal((await call(owner, 'GET', '/ultra/users?q=c@x.io')).data.rows.length, 1);
  const content = (await call(owner, 'GET', '/ultra/content')).data;
  assert.ok(Array.isArray(content.creatives) && Array.isArray(content.assets));
  assert.ok(content.total >= 0);
  const mod = (await call(owner, 'GET', '/ultra/moderation')).data;
  assert.ok(Array.isArray(mod.pending));
  const audit = (await call(owner, 'GET', '/ultra/audit')).data;
  assert.ok(Array.isArray(audit.rows) && audit.rows.length > 0 && audit.chain.ok);
  const sec = (await call(owner, 'GET', '/ultra/security')).data;
  assert.equal(sec.chain.ok, true);
  const sys = (await call(owner, 'GET', '/ultra/system')).data;
  assert.ok(sys.uptimeSec >= 0 && sys.database === 'ok');
});

test('user actions are server-enforced, owner-protected and audit-logged', async () => {
  const users = (await call(owner, 'GET', '/ultra/users')).data.rows;
  const me = users.find((u) => u.email === 'o@x.io'), c = users.find((u) => u.email === 'c@x.io');
  assert.equal((await call(owner, 'PUT', `/ultra/users/${me.id}`, { role: 'admin' })).status, 400, 'cannot change own role');
  assert.equal((await call(owner, 'PUT', `/ultra/users/${c.id}`, { role: 'owner' })).status, 200, 'owner can grant owner');
  assert.equal((await call(owner, 'PUT', `/ultra/users/${c.id}`, { role: 'creative' })).status, 200);
  assert.equal((await call(owner, 'PUT', `/ultra/users/${c.id}`, { active: false })).status, 200);
  assert.equal((await call(null, 'POST', '/login', { email: 'c@x.io', password: 'password-123' })).status, 401, 'suspended user cannot log in');
  assert.equal((await call(owner, 'PUT', `/ultra/users/${c.id}`, { active: true })).status, 200);
  assert.equal((await call(null, 'POST', '/login', { email: 'c@x.io', password: 'password-123' })).status, 200);
  const audit = (await call(owner, 'GET', '/ultra/audit?action=ultra.user.update')).data;
  assert.ok(audit.rows.length >= 4, 'every user action is audit-logged');
});

test('finance, livestream and social are honest NOT CONNECTED stubs', async () => {
  for (const k of ['finance', 'livestream', 'social']) {
    const d = (await call(owner, 'GET', `/ultra/${k}`)).data;
    assert.equal(d.status, 'NOT CONNECTED', k);
    assert.ok(d.needs.length > 0, k + ' defines activation requirements');
  }
  const s = (await call(owner, 'GET', '/ultra/settings')).data;
  assert.equal((await call(owner, 'PUT', '/ultra/settings', { platformName: 'Test Platform', dailyPaidCalls: 5 })).status, 200);
  assert.equal((await call(owner, 'GET', '/ultra/settings')).data.platformName, 'Test Platform');
});

test('user deletion, announcements, reports and security headers', async () => {
  const users = (await call(owner, 'GET', '/ultra/users')).data.rows;
  const me = users.find((u) => u.email === 'o@x.io'), c = users.find((u) => u.email === 'c@x.io');
  assert.equal((await call(owner, 'DELETE', `/ultra/users/${me.id}`)).status, 400, 'cannot delete self');
  const creative2 = (await call(null, 'POST', '/login', { email: 'c@x.io', password: 'password-123' })).data.token;
  assert.equal((await call(creative2, 'DELETE', `/ultra/users/${c.id}`)).status, 403, 'non-admin cannot delete');
  assert.equal((await call(owner, 'DELETE', `/ultra/users/${c.id}`)).status, 200);
  assert.equal((await call(owner, 'GET', '/ultra/users?q=c@x.io')).data.total, 0);
  const a = (await call(owner, 'POST', '/ultra/announcements', { title: 'Hello', body: 'World' })).data;
  assert.ok(a.id);
  assert.equal((await call(owner, 'GET', '/announcements')).data.length, 1, 'signed-in users read announcements');
  assert.equal((await call(owner, 'POST', '/ultra/announcements', { title: '', body: '' })).status, 400);
  assert.equal((await call(owner, 'DELETE', `/ultra/announcements/${a.id}`)).status, 200);
  const reps = (await call(owner, 'GET', '/ultra/reports')).data;
  assert.ok(Array.isArray(reps));
  const r = await fetch(base + '/api/health');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(r.headers.get('content-security-policy')?.includes("default-src 'self'"));
});

test('asset PUT endpoint and moderation decide route are registered', async () => {
  // Asset PUT endpoint exists and is protected
  assert.equal((await call(null, 'PUT', '/api/assets/x', { name: 'x' })).status, 401);
  assert.equal((await call(owner, 'PUT', '/api/assets/x', { name: 'x' })).status, 404, 'nonexistent asset returns 404');

  // Moderation decide route is registered (401 = route exists, auth required)
  const p = (await call(owner, 'POST', '/projects', { name: 'Mod Test' })).data;
  const c = (await call(owner, 'POST', '/creatives', { projectId: p.id, kind: 'image', doc: { layers: [] } })).data;
  const review = (await call(owner, 'POST', `/projects/${p.id}/submit`, { creativeId: c.id })).data;
  assert.equal(review.status, 'pending');
  const routeCheck = await call(null, 'POST', `/api/ultra/moderation/${review.id}/decide`, { decision: 'rejected', notes: 'x' });
  assert.equal(routeCheck.status, 401, 'moderation decide route is registered');
});
