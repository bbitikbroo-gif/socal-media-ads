import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseCommand, buildDoc } from '../server/commands.js';

test('slash and plain-language commands parse deterministically (English and Bangla)', () => {
  const p = (t) => parseCommand(t);
  let r = p('/logo ARe Technology 6s');
  assert.deepEqual([r.intent, r.template, r.duration, r.aspect, r.subject], ['create', 'logo', 6, '16:9', 'ARe Technology']);
  r = p('Make a 6 second ARe technology logo animation');
  assert.deepEqual([r.template, r.duration, r.subject], ['logo', 6, 'ARe technology']);
  r = p('৬ সেকেন্ডের ARe টেকনোলজি লোগো অ্যানিমেশন বানাও');
  assert.deepEqual([r.template, r.duration, r.subject, r.lang], ['logo', 6, 'ARe টেকনোলজি', 'bn']);
  r = p('১৫ সেকেন্ডের ভার্টিক্যাল রিলস বানাও "নতুন দিন" "নতুন ভাবনা"');
  assert.deepEqual([r.template, r.duration, r.aspect, r.texts], ['reels', 15, '9:16', ['নতুন দিন', 'নতুন ভাবনা']]);
  r = p('/video "Fresh tea" 10s 1:1 slide zoom out green');
  assert.deepEqual([r.aspect, r.transition, r.motion, r.color], ['1:1', 'slide', 'zoom-out', 'green']);
  assert.equal(p('/video Blue Mountain coffee 8s').subject, 'Blue Mountain coffee');
  assert.equal(p('/storyboard 1 minute').duration, 60);
  assert.equal(p('make a logo video for ARe and export it').then, 'export');
  assert.equal(p('/render').intent, 'render');
  assert.equal(p('ভিডিওটা রেন্ডার করো').intent, 'render');
  assert.equal(p('ডাউনলোড করো').intent, 'export');
  assert.equal(p('export the video').intent, 'export');
  assert.equal(p('/free-status').intent, 'free-status');
  for (const bad of ['', 'what is the weather', '/buy now', '/video "x" 500s', 'publish it to facebook', 'buy more credits', 'পোস্ট করো']) assert.ok(p(bad).error, bad);
});

test('built timelines are editable, exact length, and only use supplied text', () => {
  const logo = buildDoc(parseCommand('/logo ARe Technology 6s')).doc;
  assert.deepEqual([logo.scenes[0].style, logo.scenes[0].caption, logo.scenes[0].tagline], ['logo', 'ARe', 'Technology']);
  for (const d of [6, 10, 15, 30, 60, 120]) {
    const doc = buildDoc(parseCommand(`/video "a" "b" "c" "d" "e" "f" "g" ${d}s`), {}).doc;
    if (doc) assert.equal(+doc.scenes.reduce((s, x) => s + x.duration, 0).toFixed(2), d);
  }
  assert.ok(buildDoc(parseCommand('/animate 6s')).error);
  assert.deepEqual(buildDoc(parseCommand('/storyboard'), { copy: { headline: 'H', cta: 'C' } }).doc.scenes.map((s) => s.caption), ['H', 'C']);
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'titanx-cmd-'));
process.env.TITANX_DATA = dir;
delete process.env.TITANX_ALLOW_PAID;
let base, server, owner, viewer;
const call = async (token, method, url, body) => {
  const r = await fetch(base + '/api' + url, { method, headers: { authorization: 'Bearer ' + token, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  return { status: r.status, data: await r.json().catch(() => null) };
};
const cmd = (text, extra = {}, token = owner) => call(token, 'POST', '/commands', { text, ...extra });

before(async () => {
  const { app } = await import('../server/app.js');
  server = app.listen(0); base = `http://127.0.0.1:${server.address().port}`;
  const code = fs.readFileSync(path.join(dir, 'SETUP_CODE.txt'), 'utf8');
  owner = (await call('', 'POST', '/setup', { code, name: 'O', email: 'o@x.io', password: 'password-123' })).data.token;
  await call(owner, 'POST', '/users', { name: 'v', email: 'v@x.io', password: 'password-123', role: 'viewer' });
  viewer = (await call('', 'POST', '/login', { email: 'v@x.io', password: 'password-123' })).data.token;
});
after(() => { server.closeAllConnections(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('command creates a saved, editable general project and video; render passes the gate', async () => {
  const r = await cmd('/logo ARe Technology 6s');
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.action, 'preview');
  const c = (await call(owner, 'GET', '/creatives?kind=video')).data.find((x) => x.id === r.data.creativeId);
  assert.equal(c.doc.scenes[0].duration, 6);
  assert.equal((await cmd('/render', { creativeId: c.id })).data.action, 'render');
  assert.equal((await cmd('/export')).status, 409);
});

test('commands cannot bypass moderation, jurisdiction or roles', async () => {
  const before_ = (await call(owner, 'GET', '/projects')).data.length;
  for (const t of ['/video "Guaranteed winnings" 6s', '/video "Online casino jackpot" 6s', '৬ সেকেন্ডের বেটিং ভিডিও বানাও', '/reels "Double your money"']) assert.equal((await cmd(t)).status, 422, t);
  assert.equal((await call(owner, 'GET', '/projects')).data.length, before_, 'refusals create nothing');
  const bd = (await call(owner, 'POST', '/projects', { name: 'bd', brief: 'b', category: 'gambling', country: 'BD' })).data;
  const r = await cmd('/logo Acme 6s', { projectId: bd.id });
  assert.equal(r.status, 422); assert.match(r.data.error, /locked.*Bangladesh/i);
  const manual = (await call(owner, 'POST', '/creatives', { projectId: bd.id, kind: 'video', doc: { aspect: '16:9', scenes: [], subtitles: [], audio: [] } })).data;
  for (const t of ['/render', '/export']) assert.equal((await cmd(t, { creativeId: manual.id })).status, 403);
  assert.equal((await cmd('/logo ARe 6s', {}, viewer)).status, 403);
  assert.equal((await cmd('/free-status', {}, viewer)).status, 200);
});

test('logo tagline is screened like any other on-screen text', async () => {
  const r = await cmd('/logo ARe Technology 6s');
  const c = (await call(owner, 'GET', '/creatives')).data.find((x) => x.id === r.data.creativeId);
  c.doc.scenes[0].tagline = 'Guaranteed winnings';
  await call(owner, 'PUT', `/creatives/${c.id}`, { doc: c.doc });
  assert.equal((await cmd('/export', { creativeId: c.id })).status, 403);
});

test('a video creative only accepts a video file as its export', async () => {
  const r = await cmd('/logo ARe 6s');
  const f = new FormData(); f.append('projectId', r.data.projectId); f.append('creativeId', r.data.creativeId);
  f.append('file', new Blob([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')]), 'x.png');
  const res = await fetch(base + '/api/exports', { method: 'POST', headers: { authorization: 'Bearer ' + owner }, body: f });
  assert.equal(res.status, 400);
});

test('15 library templates build at 5s and 60s; awareness videos are approval-gated and cannot promote', async () => {
  const { TEMPLATES } = await import('../server/templates.js');
  assert.equal(TEMPLATES.length, 15);
  for (const t of TEMPLATES) for (const d of [5, 60]) {
    const p = parseCommand(`/${t.id} ARe Technology ${d}s`);
    assert.equal(p.template, t.id);
    const r = buildDoc(p); assert.ok(r.doc, r.error);
    assert.ok(Math.abs(r.doc.scenes.reduce((n, x) => n + x.duration, 0) - d) < 0.02);
  }
  assert.equal(parseCommand('১৫ সেকেন্ডের ARe ব্র্যান্ড ইন্ট্রো বানাও সাবটাইটেল সহ').template, 'cinematic');
  const own = buildDoc(parseCommand('/gaming "Know your limits" 20s')).doc.scenes.map((x) => x.caption);
  assert.equal(own[0], 'Know your limits'); assert.match(own.at(-1), /18\+/);
  const made = await cmd('/gaming 10s');
  assert.equal(made.status, 200, made.data.error);
  assert.equal((await cmd('/export', { creativeId: made.data.creativeId })).status, 403);
  assert.equal((await cmd('/gaming "Join now for a deposit bonus"', { projectId: made.data.projectId })).status, 422);
  const dry = await cmd('/product Widget 10s', { dryRun: true, overrides: { lines: ['Guaranteed winnings'] } });
  assert.equal(dry.status, 422);
  assert.equal((await call(owner, 'POST', '/commands', { text: '/logo ARe 6s', dryRun: true })).data.action, 'plan');
});

test('FREE ONLY is default, not switchable by API, and blocks a "connected" paid provider', async () => {
  const st = (await call(owner, 'GET', '/free-status')).data;
  assert.equal(st.freeOnly, true); assert.equal(st.nativeVideo.status, 'NOT CONNECTED');
  await call(owner, 'PUT', '/admin/settings', { freeOnly: false, emergencyStop: false });
  assert.equal((await call(owner, 'GET', '/free-status')).data.freeOnly, true);
  const { put, list } = await import('../server/db.js');
  put('integration', { id: 'int_openai', provider: 'openai', values: {}, status: 'connected', models: ['gpt-image-1', 'gpt-x'] });
  const p = (await call(owner, 'POST', '/projects', { name: 'f', brief: 'b' })).data;
  const realFetch = globalThis.fetch;
  const r = await call(owner, 'POST', '/ai/image', { projectId: p.id, prompt: 'x', provider: 'openai', model: 'gpt-image-1', approvePaid: true });
  assert.equal(r.status, 409); assert.match(r.data.error, /FREE ONLY/);
  assert.equal(globalThis.fetch, realFetch);
  assert.equal(list('usage').length, 0);
  put('integration', { id: 'int_webhook', provider: 'webhook', values: {}, status: 'saved', models: [] });
  assert.match((await call(owner, 'POST', '/integrations/webhook/test', { confirm: true })).data.error, /FREE ONLY/);
});

test('FREE ONLY blocks external API workflow nodes', async () => {
  const p = (await call(owner, 'POST', '/projects', { name: 'api', brief: 'b' })).data;
  const n = (id, type, config = {}) => ({ id, type, position: { x: 0, y: 0 }, data: { label: id, config } });
  const w = (await call(owner, 'POST', '/workflows', { name: 'a', graph: { nodes: [n('a', 'input'), n('b', 'api', { url: 'https://example.com' })], edges: [{ id: 'e', source: 'a', target: 'b' }] } })).data;
  const run = (await call(owner, 'POST', '/runs', { workflowId: w.id, projectId: p.id })).data;
  await new Promise((s) => setTimeout(s, 200));
  const done = (await call(owner, 'GET', '/workflows')).data.runs.find((x) => x.id === run.id);
  assert.equal(done.status, 'blocked'); assert.match(done.reason, /FREE ONLY/);
});
