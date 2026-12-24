import express from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, DATA, list, get, put, del, uid, now, audit, verifyAudit, settings, sha, freeOnly } from './db.js';
import { seed, TEMPLATES } from './seed.js';
import { PLATFORMS, screenText, mentionsGambling, evaluate, preflight, REASONS } from './compliance.js';
import { parseCommand, buildDoc, HELP, applyOverrides, conceptFor } from './commands.js';
import { TEMPLATES as VIDEO_TEMPLATES } from './templates.js';
import { bus, emit, HttpError, need, evaluateProject, exportGate, requestReview, runAudit, runAgent, saveExport, copyPack, countBy } from './core.js';
import { SKILLS } from './agents.js';
import { ultraRoutes } from './ultra.js';
import { startRun, advance, validateGraph, recoverRuns } from './workflow.js';
import { PROVIDERS, publicStatus, saveCredentials, testConnection, availableModels, generateText, generateImage, generateVoice } from './providers.js';
import { safeFetch, htmlToText } from './net.js';

seed();
recoverRuns();

export const PERMS = {
  owner: ['*'], admin: ['*'],
  creative: ['project.write', 'creative.write', 'asset.write', 'workflow.write', 'run', 'export', 'audit.run', 'ai'],
  reviewer: ['compliance.write', 'review.decide', 'audit.run', 'run', 'export'],
  viewer: [],
};
const can = (u, p) => PERMS[u.role]?.includes('*') || PERMS[u.role]?.includes(p);
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).then((v) => { if (!res.headersSent) res.json(v ?? { ok: true }); }).catch(next);
const perm = (p) => (req, _res, next) => (can(req.user, p) ? next() : next(new HttpError(403, `Your role (${req.user.role}) lacks permission: ${p}`)));
const adminOnly = perm('admin');
const str = (v, max = 4000) => String(v ?? '').slice(0, max);
const pickKeys = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));

const hashPw = (pw, salt = crypto.randomBytes(16).toString('hex')) => salt + ':' + crypto.scryptSync(pw, salt, 64).toString('hex');
const checkPw = (pw, stored) => { const [salt] = stored.split(':'); return crypto.timingSafeEqual(Buffer.from(hashPw(pw, salt)), Buffer.from(stored)); };
const publicUser = (u) => u && { id: u.id, email: u.email, name: u.name, role: u.role, active: !!u.active, created: u.created };
const userCount = () => db.prepare('SELECT COUNT(*) n FROM users').get().n;
function setupCode() {
  const f = path.join(DATA, 'SETUP_CODE.txt');
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(6).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(f, 'utf8').trim();
}
if (!userCount()) setupCode();
const SESSION_TTL_MS = Number(process.env.TITANX_SESSION_TTL_HOURS || 12) * 3600e3;
function session(u) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(token), u.id, Date.now() + SESSION_TTL_MS);
  return { token, user: publicUser(u), perms: PERMS[u.role] };
}
function createUser({ email, name, password, role }) {
  if (!/^\S+@\S+\.\S+$/.test(email || '')) throw new HttpError(400, 'Valid email required');
  if (String(password || '').length < 10) throw new HttpError(400, 'Password must be at least 10 characters');
  if (!PERMS[role]) throw new HttpError(400, 'Unknown role');
  const u = { id: uid('usr'), email: email.toLowerCase(), name: str(name, 80) || email, role };
  try { db.prepare('INSERT INTO users(id,email,name,role,hash,active,created) VALUES(?,?,?,?,?,1,?)').run(u.id, u.email, u.name, u.role, hashPw(password), now()); }
  catch { throw new HttpError(409, 'That email already exists'); }
  return { ...u, active: 1 };
}

export const app = express();
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self' data:; frame-ancestors 'self'");
  next();
});
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({ 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'permissions-policy': 'camera=(), microphone=(), geolocation=()' });
  next();
});
app.use(express.json({ limit: '2mb' }));
app.use((req, _res, next) => { req.body ||= {}; next(); });

const hits = new Map();
function limit(key, max) {
  const t = Date.now();
  const arr = (hits.get(key) || []).filter((x) => t - x < 60000);
  if (arr.length >= max) throw new HttpError(429, 'Too many requests, wait a minute');
  arr.push(t); hits.set(key, arr);
}

app.get('/api/health', (_q, res) => res.json({ ok: true }));
app.get('/api/setup', (_q, res) => res.json({ needsSetup: !userCount() }));
app.post('/api/setup', wrap((req) => {
  limit('setup', 10);
  if (userCount()) throw new HttpError(409, 'Already set up');
  if (req.body.code?.trim() !== setupCode()) throw new HttpError(403, 'Wrong setup code (see data/SETUP_CODE.txt on the server)');
  const u = createUser({ ...req.body, role: 'owner' });
  fs.rmSync(path.join(DATA, 'SETUP_CODE.txt'), { force: true });
  audit(u.email, 'setup.owner', u.id);
  return session(u);
}));
app.post('/api/login', wrap((req) => {
  const email = str(req.body.email, 200).toLowerCase();
  limit('login:' + email, 8);
  const u = db.prepare('SELECT * FROM users WHERE email=? AND active=1').get(email);
  if (!u || !checkPw(str(req.body.password, 200), u.hash)) { audit(email, 'login.failed'); throw new HttpError(401, 'Wrong email or password'); }
  audit(u.email, 'login');
  return session(u);
}));

// Owner first-time password setup (only when owner account exists but has no valid password)
const validatePasswordStrength = (pw) => {
  const errors = [];
  if (pw.length < 10) errors.push('Password must be at least 10 characters');
  if (!/[A-Z]/.test(pw)) errors.push('Password must contain at least one uppercase letter');
  if (!/[a-z]/.test(pw)) errors.push('Password must contain at least one lowercase letter');
  if (!/[0-9]/.test(pw)) errors.push('Password must contain at least one number');
  if (!/[^A-Za-z0-9]/.test(pw)) errors.push('Password must contain at least one special character');
  return errors;
};

app.get('/api/owner-setup-status', (_q, res) => {
  const owner = db.prepare('SELECT id, email, role, active, setup_token, setup_token_expires FROM users WHERE role=? AND active=1').get('owner');
  if (!owner) return res.json({ needsSetup: false, hasToken: false });
  const hasValidToken = owner.setup_token && owner.setup_token_expires && Date.now() < owner.setup_token_expires;
  res.json({ needsSetup: !owner.hash, hasToken: !!hasValidToken, email: owner.email, role: owner.role });
});

app.post('/api/owner-setup-password', wrap((req) => {
  limit('owner-setup', 5);
  const { token, password, confirmPassword } = req.body || {};
  if (!token || !password || !confirmPassword) throw new HttpError(400, 'Token, password, and confirmation are required');
  if (password !== confirmPassword) throw new HttpError(400, 'Passwords do not match');
  const strengthErrors = validatePasswordStrength(password);
  if (strengthErrors.length) throw new HttpError(400, strengthErrors.join('. '));

  const owner = db.prepare('SELECT * FROM users WHERE role=? AND active=1').get('owner');
  if (!owner) throw new HttpError(404, 'Owner account not found');
  if (!owner.setup_token || owner.setup_token !== token.trim()) throw new HttpError(403, 'Invalid setup token');
  if (!owner.setup_token_expires || Date.now() >= owner.setup_token_expires) throw new HttpError(403, 'Setup token expired');
  if (owner.hash) throw new HttpError(409, 'Password already set');

  db.prepare('UPDATE users SET hash=?, setup_token=NULL, setup_token_expires=NULL WHERE id=?').run(hashPw(password), owner.id);
  audit(owner.email, 'owner.password.setup', owner.id);
  return session(owner);
}));

// Password reset via reset token (admin-assisted recovery, no email dependency)
app.post('/api/auth/generate-reset-token', adminOnly, wrap((req) => {
  limit('gen-reset-token', 5);
  const { email } = req.body || {};
  if (!email) throw new HttpError(400, 'Email is required');
  const u = db.prepare('SELECT * FROM users WHERE email=? AND active=1').get(email.toLowerCase());
  if (!u) throw new HttpError(404, 'User not found');
  const crypto = require('node:crypto');
  const token = crypto.randomBytes(32).toString('hex');
  const expires = Date.now() + 60 * 60 * 1000; // 1 hour
  db.prepare('UPDATE users SET reset_token=?, reset_token_expires=? WHERE id=?').run(token, expires, u.id);
  audit(req.user.email, 'auth.reset-token.generate', u.id, email);
  return { token, expiresAt: new Date(expires).toISOString() };
}));

app.post('/api/auth/reset-password', wrap((req) => {
  limit('reset-password', 5);
  const { token, password, confirmPassword } = req.body || {};
  if (!token || !password || !confirmPassword) throw new HttpError(400, 'Token, password, and confirmation are required');
  if (password !== confirmPassword) throw new HttpError(400, 'Passwords do not match');
  const strengthErrors = validatePasswordStrength(password);
  if (strengthErrors.length) throw new HttpError(400, strengthErrors.join('. '));

  const u = db.prepare('SELECT * FROM users WHERE reset_token=? AND active=1').get(token.trim());
  if (!u) throw new HttpError(403, 'Invalid reset token');
  if (!u.reset_token_expires || Date.now() >= u.reset_token_expires) throw new HttpError(403, 'Reset token expired');

  db.prepare('UPDATE users SET hash=?, reset_token=NULL, reset_token_expires=NULL WHERE id=?').run(hashPw(password), u.id);
  audit(u.email, 'auth.password.reset', u.id);
  return session(u);
}));

app.use('/api', (req, _res, next) => {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  const s = token && db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.active=1').get(sha(token), Date.now());
  if (!s) return next(new HttpError(401, 'Sign in required'));
  req.user = s; req.token = sha(token);
  next();
});

app.get('/api/me', (req, res) => res.json({ user: publicUser(req.user), perms: PERMS[req.user.role] }));
app.post('/api/logout', wrap((req) => { db.prepare('DELETE FROM sessions WHERE token=?').run(req.token); }));

app.get('/api/events', (req, res) => {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' });
  res.write(':ok\n\n');
  const send = (e) => res.write(`data: ${JSON.stringify(e)}\n\n`);
  bus.add(send);
  const ping = setInterval(() => res.write(':p\n\n'), 20000);
  req.on('close', () => { clearInterval(ping); bus.delete(send); });
});

/* ---------- projects (with per-project access control) ---------- */
const sees = (u, p) => ['owner', 'admin', 'reviewer'].includes(u.role) || p.ownerId === u.id || (p.memberIds || []).includes(u.id);
const access = (req, id) => { const p = need(get('project', id), 'Project not found'); if (!sees(req.user, p)) throw new HttpError(403, 'No access to this project'); return p; };
const visible = (req) => new Set(list('project').filter((p) => sees(req.user, p)).map((p) => p.id));
const scoped = (req, arr) => { const v = visible(req); return arr.filter((x) => !x.projectId || v.has(x.projectId)); };
function cleanProject(b) {
  const p = pickKeys(b, ['name', 'brief', 'category', 'country', 'region', 'platforms', 'targetMinAge', 'operatorName', 'licenseId', 'landingUrl', 'copy', 'promoTerms', 'memberIds']);
  if ('name' in p && !str(p.name).trim()) throw new HttpError(400, 'Project name is required');
  if ('category' in p && !['general', 'gambling', 'responsible_gaming'].includes(p.category)) throw new HttpError(400, 'Unknown category');
  if ('platforms' in p) p.platforms = [].concat(p.platforms).filter((x) => PLATFORMS.includes(x));
  if (p.country) p.country = str(p.country, 2).toUpperCase();
  if (p.landingUrl && !/^https?:\/\//i.test(p.landingUrl)) throw new HttpError(400, 'Destination URL must start with http(s)://');
  if (p.copy) p.copy = Object.fromEntries(['headline', 'body', 'cta', 'disclosure'].map((k) => [k, str(p.copy[k])]));
  for (const k of ['name', 'brief', 'region', 'operatorName', 'promoTerms', 'landingUrl']) if (k in p) p[k] = str(p[k]);
  return p;
}
app.get('/api/projects', wrap((req) => list('project').filter((p) => sees(req.user, p)).map((p) => ({ ...p, status: evaluateProject(p.id).status }))));
app.post('/api/projects', perm('project.write'), wrap((req) => {
  const p = put('project', { category: 'general', platforms: [], copy: {}, targetMinAge: 18, brief: '', ...cleanProject({ name: '', ...req.body }), ownerId: req.user.id });
  audit(req.user.email, 'project.create', p.id, p.name); emit('project'); return p;
}));
app.put('/api/projects/:id', perm('project.write'), wrap((req) => {
  const cur = access(req, req.params.id);
  const patch = cleanProject(req.body);
  if (patch.memberIds && !['owner', 'admin'].includes(req.user.role) && cur.ownerId !== req.user.id) delete patch.memberIds;
  const p = put('project', { ...cur, ...patch });
  audit(req.user.email, 'project.update', p.id); emit('project'); return p;
}));
app.delete('/api/projects/:id', perm('project.write'), wrap((req) => {
  access(req, req.params.id);
  for (const t of ['creative', 'translation', 'review']) for (const x of list(t)) if (x.projectId === req.params.id) del(t, x.id);
  del('project', req.params.id);
  audit(req.user.email, 'project.delete', req.params.id); emit('project');
}));
app.get('/api/projects/:id/evaluate', wrap((req) => { access(req, req.params.id); return evaluateProject(req.params.id, { creativeId: req.query.creativeId }); }));
app.get('/api/projects/:id/gate', wrap((req) => { access(req, req.params.id); return exportGate(req.params.id, req.query.creativeId || null); }));
app.get('/api/projects/:id/preflight', wrap((req) => { access(req, req.params.id); const project = need(get('project', req.params.id)); return preflight({ project, texts: [], translations: list('translation').filter((x) => x.projectId === project.id), jurisdictions: list('jurisdiction'), licenses: list('license'), authorizations: list('authorization'), policies: list('policy'), audits: list('audit_report') }); }));
app.post('/api/projects/:id/submit', perm('project.write'), wrap((req) => { access(req, req.params.id); return requestReview(req.params.id, req.body.creativeId || null, req.user); }));
app.post('/api/projects/:id/export-copy', perm('export'), wrap((req) => {
  const p = access(req, req.params.id);
  return saveExport({ projectId: p.id, filename: `${p.name}-copy-pack.json`, buffer: Buffer.from(copyPack(p.id)), user: req.user, kind: 'copy-pack' });
}));

/* ---------- creatives (image designs and video timelines) with version history ---------- */
app.get('/api/creatives', wrap((req) => scoped(req, list('creative')).filter((c) => !req.query.kind || c.kind === req.query.kind)));
app.post('/api/creatives', perm('creative.write'), wrap((req) => {
  access(req, req.body.projectId);
  if (!['image', 'video'].includes(req.body.kind)) throw new HttpError(400, 'kind must be image or video');
  const c = put('creative', { projectId: req.body.projectId, kind: req.body.kind, name: str(req.body.name, 100) || 'Untitled', doc: req.body.doc || {}, versions: [] });
  audit(req.user.email, 'creative.create', c.id); emit('creative'); return c;
}));
app.put('/api/creatives/:id', perm('creative.write'), wrap((req) => {
  const c = need(get('creative', req.params.id)); access(req, c.projectId);
  const changed = req.body.doc && JSON.stringify(req.body.doc) !== JSON.stringify(c.doc);
  const versions = changed ? [{ at: now(), by: req.user.name, doc: c.doc }, ...c.versions].slice(0, 25) : c.versions;
  const out = put('creative', { ...c, name: str(req.body.name || c.name, 100), doc: req.body.doc || c.doc, versions });
  emit('creative'); return out;
}));
app.delete('/api/creatives/:id', perm('creative.write'), wrap((req) => {
  const c = need(get('creative', req.params.id)); access(req, c.projectId); del('creative', c.id); audit(req.user.email, 'creative.delete', c.id); emit('creative');
}));

/* ---------- local command-to-video (deterministic, no external calls) ---------- */
function freeStatus() {
  return {
    freeOnly: freeOnly(),
    localEngine: { name: 'Browser canvas + WebCodecs motion graphics', cost: 0, generativeAI: false, externalCalls: false },
    nativeVideo: { status: 'NOT CONNECTED', reason: 'No official, zero-cost, authorized video-generation interface is exposed to this app.', manualUrl: 'https://arena.ai/video', verifiedFreeQuota: null,
      // Saved credentials never count as a video connection: this app has no video-generation adapter.
      checked: list('integration').map((i) => ({ provider: i.provider, status: i.status, videoAdapter: false })) },
    paidProviderCalls: freeOnly() ? 'BLOCKED' : 'Allowed by server operator, with per-call approval',
    paidCallsRecordedToday: list('usage').filter((u) => u.created.startsWith(now().slice(0, 10))).length,
  };
}
app.get('/api/free-status', wrap(() => freeStatus()));
app.get('/api/video-templates', wrap(() => VIDEO_TEMPLATES.map(({ beats, ...t }) => ({ ...t, scenes: beats.length }))));
app.post('/api/commands', wrap((req) => {
  limit('cmd:' + req.user.id, 40);
  const text = str(req.body.text, 700);
  let plan = parseCommand(text);
  if (plan.intent === 'create') plan = applyOverrides(plan, req.body.overrides);
  const dryRun = req.body.dryRun === true;
  if (plan.error) throw new HttpError(422, plan.error);
  if (plan.intent === 'help') return { action: 'help', message: HELP };
  if (plan.intent === 'free-status') return { action: 'free-status', status: freeStatus(), message: `FREE ONLY ${freeOnly() ? 'is on' : 'is OFF'}. Local motion graphics cost nothing. Native AI video: NOT CONNECTED.` };
  const require_ = (p) => { if (!can(req.user, p)) throw new HttpError(403, `Your role (${req.user.role}) lacks permission: ${p}`); };

  if (plan.intent === 'render' || plan.intent === 'export') {
    require_('export');
    const c = get('creative', req.body.creativeId);
    if (!c || c.kind !== 'video') throw new HttpError(409, 'Open or create a video first, then use /render or /export.');
    access(req, c.projectId);
    const gate = exportGate(c.projectId, c.id);
    if (!gate.allowed) { audit(req.user.email, 'command.blocked', c.id, gate.reasons.join(' ')); throw new HttpError(403, `${plan.intent === 'render' ? 'Render' : 'Export'} blocked. ${gate.reasons.join(' ')}`); }
    return { action: plan.intent, creativeId: c.id, projectId: c.projectId, message: 'Compliance gate passed.' };
  }

  require_('creative.write');
  let project = req.body.projectId ? access(req, req.body.projectId) : null;
  if (!project) require_('project.write');
  const refuse = (why) => { audit(req.user.email, 'command.refused', project?.id || '', why); throw new HttpError(422, why); };
  if (dryRun && plan.intent !== 'create') return { action: plan.intent, plan };
  const bad = screenText([text, ...(plan.lines || [])].join('\n')).filter((f) => f.severity === 'prohibited');
  if (bad.length) refuse('Refused: ' + bad.map((f) => f.message).join(' '));
  if (mentionsGambling([text, ...(plan.lines || [])].join('\n')) && plan.template !== 'gaming' && !['gambling', 'responsible_gaming'].includes(project?.category))
    refuse('Refused: gambling content cannot be created in a general project. Create a project classified as Gambling and complete verification.');
  if (project?.category === 'gambling') {
    const lock = evaluateProject(project.id, { skip: ['landing', 'translations'] }).findings.find((f) => ['prohibited', 'authorization', 'unverified'].includes(f.severity));
    if (lock) refuse('Regulated creation is locked: ' + lock.message);
  }

  // Awareness videos never go into a general project: they get their own, approval-gated one.
  let moved = false;
  if (plan.template === 'gaming' && project && !['gambling', 'responsible_gaming'].includes(project.category)) { require_('project.write'); project = null; moved = true; }
  const visibleIds = visible(req);
  const usable = list('asset').filter((a) => /^(image|video)\//.test(a.mime) && (!a.projectId || visibleIds.has(a.projectId)));
  let assets = [].concat(req.body.assetIds || []).slice(0, 12).map((id) => need(usable.find((a) => a.id === id), 'Selected asset is not available'));
  if (plan.assetName) {
    const q = plan.assetName.toLowerCase();
    const hit = usable.find((a) => a.name.toLowerCase() === q) || usable.find((a) => a.name.toLowerCase().includes(q));
    assets = [need(hit, `No asset named "${plan.assetName}"`), ...assets];
  }
  const built = buildDoc(plan, { assets, copy: project?.copy, brief: project?.brief });
  if (built.error) throw new HttpError(422, built.error);
  const category = plan.template === 'gaming' ? 'responsible_gaming' : 'general';
  // Screen the finished timeline as the export gate will, before anything is saved.
  const draft = project || { name: text, brief: '', category, platforms: [], copy: {}, targetMinAge: 18 };
  const onScreen = built.doc.scenes.flatMap((x) => [x.title, x.caption, x.tagline, x.voiceover]).filter(Boolean);
  const blocked = evaluate({ project: draft, texts: onScreen, jurisdictions: list('jurisdiction'), skip: new Set(['policies', 'landing', 'translations']) }).findings.filter((f) => f.severity === 'prohibited');
  if (blocked.length) refuse('Refused: ' + blocked.map((f) => f.message).join(' '));
  const concept = conceptFor(plan, built.doc);
  if (dryRun) return { action: 'plan', plan, concept, doc: built.doc, category: draft.category };
  const label = (plan.texts[0] || plan.subject || built.doc.scenes[0].caption || plan.template).slice(0, 60);
  if (!project) {
    project = put('project', { name: `${label} (${plan.template})`, brief: text, category, platforms: [], copy: {}, targetMinAge: 18, ownerId: req.user.id });
    audit(req.user.email, 'project.create', project.id, 'from command'); emit('project');
  }
  const creative = put('creative', { projectId: project.id, kind: 'video', name: `${label} ${plan.template}`.slice(0, 90), doc: built.doc, versions: [], command: text, concept });
  audit(req.user.email, 'command.create', creative.id, text.slice(0, 200)); emit('creative');
  return { action: plan.then || 'preview', creativeId: creative.id, projectId: project.id, plan, concept, message: `Created an editable ${plan.duration}s ${plan.aspect} ${concept.title} with ${built.doc.scenes.length} scene(s). Local motion graphics, not generative AI.${moved ? ' Saved in a new Responsible Gaming project, which needs human approval to export.' : project.category !== 'general' ? ` It is in “${project.name}”, a regulated project: export needs human approval. Clear the project selection to start a general one.` : ''}` };
}));

/* ---------- assets ---------- */
const MB = 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 60 * MB, files: 1 } });
function sniff(b) {
  const s = b.subarray(0, 16).toString('latin1');
  if (s.startsWith('\x89PNG')) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP') return 'image/webp';
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WAVE') return 'audio/wav';
  if (s.startsWith('ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return 'audio/mpeg';
  if (s.startsWith('OggS')) return 'audio/ogg';
  if (b.readUInt32BE(0) === 0x1a45dfa3) return 'video/webm';
  if (s.slice(4, 8) === 'ftyp') return 'video/mp4';
  return null;
}
function storeAsset(buffer, meta, user) {
  const mime = sniff(buffer);
  if (!mime) throw new HttpError(400, 'Unsupported file type (PNG, JPEG, WebP, MP3, WAV, OGG, MP4, WebM)');
  const token = crypto.randomBytes(16).toString('hex');
  const a = put('asset', { name: str(meta.name, 120) || 'asset', mime, size: buffer.length, sha256: sha(buffer), token, tags: str(meta.tags, 200), license: str(meta.license, 500), sourceUrl: str(meta.sourceUrl, 800), projectId: meta.projectId || null, parentId: meta.parentId || null, origin: meta.origin || 'upload', by: user.name });
  fs.writeFileSync(path.join(DATA, 'media', a.id), buffer, { flag: 'wx' }); // originals are never overwritten
  audit(user.email, 'asset.create', a.id, a.name); emit('asset');
  return a;
}
app.get('/api/assets', wrap((req) => scoped(req, list('asset'))));
app.post('/api/assets', perm('asset.write'), upload.single('file'), wrap((req) => { need(req.file, 'No file', 400); if (req.body.projectId) access(req, req.body.projectId); return storeAsset(req.file.buffer, { ...req.body, name: req.body.name || req.file.originalname }, req.user); }));
app.delete('/api/assets/:id', perm('asset.write'), wrap((req) => {
  const a = need(get('asset', req.params.id));
  if (a.projectId) access(req, a.projectId);
  const used = list('creative').find((c) => JSON.stringify(c.doc).includes(a.id));
  if (used) throw new HttpError(409, `Asset is used by "${used.name}"`);
  del('asset', a.id); fs.rmSync(path.join(DATA, 'media', a.id), { force: true }); audit(req.user.email, 'asset.delete', a.id); emit('asset');
}));
app.put('/api/assets/:id', perm('asset.write'), wrap((req) => {
  const a = need(get('asset', req.params.id));
  if (a.projectId) access(req, a.projectId);
  const patch = pickKeys(req.body, ['name', 'tags', 'license', 'sourceUrl', 'projectId']);
  if (patch.name !== undefined) patch.name = str(patch.name, 120) || a.name;
  if (patch.tags !== undefined) patch.tags = str(patch.tags, 200);
  if (patch.license !== undefined) patch.license = str(patch.license, 500);
  if (patch.sourceUrl !== undefined) patch.sourceUrl = str(patch.sourceUrl, 800);
  if (patch.projectId !== undefined) {
    if (patch.projectId === null || patch.projectId === '') delete patch.projectId;
    else access(req, patch.projectId);
  }
  const out = put('asset', { ...a, ...patch });
  audit(req.user.email, 'asset.update', a.id, patch.name ? `name=${patch.name}` : '');
  emit('asset'); return out;
}));

// Openly licensed stock (Creative Commons / public domain) through the Openverse API. Commercial-use and modification only.
app.get('/api/stock', perm('asset.write'), wrap(async (req) => {
  limit('stock:' + req.user.id, 15);
  const kind = req.query.kind === 'audio' ? 'audio' : 'images';
  const r = await safeFetch(`https://api.openverse.org/v1/${kind}/?page_size=12&license_type=commercial,modification&q=${encodeURIComponent(str(req.query.q, 100))}`);
  if (r.status !== 200) throw new HttpError(502, `Stock provider returned HTTP ${r.status}`);
  return JSON.parse(r.text).results.map((x) => ({ id: x.id, title: x.title, url: x.url, thumbnail: x.thumbnail || null, license: `${x.license} ${x.license_version || ''}`.trim(), creator: x.creator, landing: x.foreign_landing_url }));
}));
app.post('/api/stock/import', perm('asset.write'), wrap(async (req) => {
  const kind = req.body.kind === 'audio' ? 'audio' : 'images';
  if (!/^[0-9a-f-]{36}$/.test(req.body.id || '')) throw new HttpError(400, 'Bad stock id');
  // Re-read metadata from the provider so the recorded licence cannot be forged by the client.
  const meta = JSON.parse((await safeFetch(`https://api.openverse.org/v1/${kind}/${req.body.id}/`)).text);
  const file = await safeFetch(meta.url, { maxBytes: 40 * MB, timeout: 45000 });
  if (file.status !== 200 || file.truncated) throw new HttpError(502, 'Could not download that file');
  return storeAsset(file.buffer, { name: meta.title, origin: 'openverse', sourceUrl: meta.foreign_landing_url, license: `${meta.license} ${meta.license_version || ''} — ${meta.attribution || meta.creator}` }, req.user);
}));

/* ---------- exports ---------- */
app.get('/api/exports', wrap((req) => scoped(req, list('export'))));
app.post('/api/exports', perm('export'), upload.single('file'), wrap((req) => {
  const { projectId, creativeId } = req.body;
  access(req, projectId); need(req.file, 'No file', 400);
  need(creativeId, 'Media exports must reference the reviewed design or video', 400);
  const mime = sniff(req.file.buffer);
  const creative = need(get('creative', creativeId), 'Creative not found');
  if (!mime || !mime.startsWith(creative.kind === 'video' ? 'video/' : 'image/')) throw new HttpError(400, `Unsupported export format for a ${creative.kind}`);
  return saveExport({ projectId, creativeId, filename: req.file.originalname, buffer: req.file.buffer, user: req.user, kind: 'media' });
}));
app.get('/api/exports/:id/download', wrap((req, res) => {
  const e = need(get('export', req.params.id)); access(req, e.projectId);
  res.download(path.resolve(DATA, 'exports', e.id), e.filename, { dotfiles: 'allow' });
  return new Promise((r) => res.on('close', r));
}));

/* ---------- reviews ---------- */
app.get('/api/reviews', wrap((req) => scoped(req, list('review'))));
app.post('/api/reviews/:id/decide', perm('review.decide'), wrap(async (req) => {
  const r = need(get('review', req.params.id));
  if (r.status !== 'pending') throw new HttpError(409, 'Already decided');
  const decision = req.body.decision === 'approved' ? 'approved' : 'rejected';
  const notes = str(req.body.notes, 2000);
  if (decision === 'rejected' && !notes.trim()) throw new HttpError(400, 'Give a reason for rejection');
  if (decision === 'approved') {
    const gate = exportGate(r.projectId, r.creativeId);
    if (gate.hash !== r.hash) throw new HttpError(409, 'Content changed since submission. Ask the creator to resubmit.');
    if (!gate.evaluation.eligible) throw new HttpError(409, `Cannot approve: ${gate.evaluation.status}`);
    if (gate.evaluation.regulated && r.requestedBy === req.user.id) throw new HttpError(403, 'Separation of duties: regulated material must be approved by someone other than the submitter.');
  }
  const out = put('review', { ...r, status: decision, notes, decidedBy: req.user.id, decidedByName: req.user.name, decidedAt: now() });
  audit(req.user.email, 'review.' + decision, r.id, notes); emit('review');
  if (r.runId) await advance(r.runId, db.prepare('SELECT * FROM users WHERE id=?').get(get('run', r.runId)?.userId) || req.user);
  return out;
}));

/* ---------- compliance registers ---------- */
app.get('/api/compliance', wrap(() => ({ policies: list('policy'), jurisdictions: list('jurisdiction'), licenses: list('license'), authorizations: list('authorization') })));
const registers = {
  licenses: ['license', ['operator', 'jurisdiction', 'regulator', 'number', 'registryUrl', 'expires', 'notes']],
  authorizations: ['authorization', ['operator', 'jurisdiction', 'platform', 'reference', 'evidenceUrl', 'expires', 'notes']],
  jurisdictions: ['jurisdiction', ['code', 'name', 'status', 'minAge', 'basis', 'sourceUrl', 'blockedRegions']],
};
app.post('/api/compliance/:kind', wrap((req) => {
  const [type, keys] = need(registers[req.params.kind]);
  if (!can(req.user, type === 'jurisdiction' ? 'compliance.write' : 'project.write') && !can(req.user, 'compliance.write')) throw new HttpError(403, 'Not permitted');
  const data = pickKeys(req.body, keys);
  if (type === 'jurisdiction') {
    data.code = str(data.code, 2).toUpperCase();
    if (!/^[A-Z]{2}$/.test(data.code) || !data.name) throw new HttpError(400, 'Two-letter country code and name required');
    if (list('jurisdiction').some((j) => j.code === data.code)) throw new HttpError(409, 'That country is already recorded');
    if (!['licensed', 'prohibited', 'unverified'].includes(data.status)) data.status = 'unverified';
    if (data.status === 'licensed' && !/^https:\/\//.test(data.sourceUrl || '')) throw new HttpError(400, 'An official https source URL is required');
    data.blockedRegions = str(data.blockedRegions).split(',').map((s) => s.trim()).filter(Boolean);
    data.verifiedAt = data.status === 'unverified' ? null : now();
    data.verifiedBy = req.user.name;
    data.id = 'jur_' + data.code;
  } else {
    if (!data.operator || !data.jurisdiction) throw new HttpError(400, 'Operator and country are required');
    data.jurisdiction = str(data.jurisdiction, 2).toUpperCase();
    data.status = 'pending'; data.submittedBy = req.user.id;
  }
  const out = put(type, data);
  audit(req.user.email, type + '.create', out.id); emit('compliance'); return out;
}));
app.post('/api/compliance/:kind/:id/verify', perm('compliance.write'), wrap((req) => {
  const [type] = need(registers[req.params.kind]);
  const r = need(get(type, req.params.id));
  if (r.locked) throw new HttpError(403, 'This record is a locked legal safeguard');
  const status = req.body.status === 'verified' ? 'verified' : 'rejected';
  if (status === 'verified') {
    const url = type === 'license' ? r.registryUrl : r.evidenceUrl;
    if (!/^https:\/\//.test(url || '') || !(type === 'license' ? r.number : r.reference)) throw new HttpError(400, 'Cannot verify without a reference number and an https evidence/registry URL');
    if (!r.expires || Date.parse(r.expires) < Date.now()) throw new HttpError(400, 'A future expiry date is required');
    if (str(req.body.note).trim().length < 10) throw new HttpError(400, 'Describe what you checked (at least 10 characters)');
  }
  const out = put(type, { ...r, status, verifiedBy: req.user.name, verifiedAt: now(), verificationNote: str(req.body.note) });
  audit(req.user.email, `${type}.${status}`, r.id); emit('compliance'); return out;
}));
app.delete('/api/compliance/:kind/:id', perm('compliance.write'), wrap((req) => {
  const [type] = need(registers[req.params.kind]);
  const r = need(get(type, req.params.id));
  if (r.locked) throw new HttpError(403, 'This record is a locked legal safeguard');
  del(type, r.id); audit(req.user.email, type + '.delete', r.id); emit('compliance');
}));
app.post('/api/policies/:id/fetch', perm('audit.run'), wrap(async (req) => {
  const p = need(get('policy', req.params.id));
  if (!p.url) throw new HttpError(400, 'Set an official source URL first');
  const r = await safeFetch(p.url, { headers: { 'user-agent': 'Mozilla/5.0 TitanX-PolicyResearch', 'accept-language': 'en' } });
  if (r.status !== 200) throw new HttpError(502, `Official source returned HTTP ${r.status}`);
  const text = htmlToText(r.text);
  const at = text.search(/gambling/i);
  const snapshot = at < 0 ? '' : text.slice(Math.max(0, at - 200), at + 6000);
  const hash = sha(snapshot);
  const changed = p.contentHash && p.contentHash !== hash;
  const out = put('policy', { ...p, snapshot, contentHash: hash, fetchedAt: now(), fetchNote: snapshot.length < 800 ? 'Little readable policy text was extracted (page is script-rendered). Read it at the source.' : 'Extract retrieved. A human must read the full source before verifying.', status: changed || !snapshot ? 'unverified' : p.status });
  audit(req.user.email, 'policy.fetch', p.id, hash); emit('compliance'); return out;
}));
app.put('/api/policies/:id', perm('compliance.write'), wrap((req) => {
  const p = need(get('policy', req.params.id));
  let next = { ...p };
  if (req.body.url !== undefined && req.body.url !== p.url) {
    if (req.body.url && !/^https:\/\//.test(req.body.url)) throw new HttpError(400, 'https URL required');
    next = { ...next, url: str(req.body.url, 500), status: 'unverified', snapshot: '', contentHash: '' };
  }
  if (req.body.status === 'verified') {
    if (!next.url || !str(req.body.version).trim()) throw new HttpError(400, 'Source URL and a version label are required');
    next = { ...next, status: 'verified', version: str(req.body.version, 100), verifiedAt: now(), verifiedBy: req.user.name };
  } else if (req.body.status === 'unverified') next.status = 'unverified';
  const out = put('policy', next);
  audit(req.user.email, 'policy.' + out.status, p.id, out.version); emit('compliance'); return out;
}));

/* ---------- landing audits and rejections ---------- */
app.get('/api/audits', wrap((req) => scoped(req, list('audit_report'))));
app.post('/api/audits', perm('audit.run'), wrap(async (req) => {
  limit('audit:' + req.user.id, 10);
  if (req.body.projectId) access(req, req.body.projectId);
  try { return await runAudit(str(req.body.url, 1000), req.body.projectId, req.user); }
  catch (e) { throw e.status ? e : new HttpError(400, 'Audit failed: ' + e.message); }
}));
app.get('/api/rejections', wrap((req) => scoped(req, list('rejection'))));
app.post('/api/rejections', perm('project.write'), wrap((req) => {
  const notice = str(req.body.notice, 6000).trim();
  if (notice.length < 20) throw new HttpError(400, 'Paste the actual rejection notice (at least 20 characters)');
  if (req.body.projectId) access(req, req.body.projectId);
  const platform = PLATFORMS.includes(req.body.platform) ? req.body.platform : 'other';
  const matches = REASONS.filter(([re]) => re.test(notice)).map(([, area, recommendation]) => ({ area, recommendation }));
  const policy = get('policy', 'pol_' + platform);
  const ev = req.body.projectId ? evaluateProject(req.body.projectId) : null;
  const out = put('rejection', { notice, platform, projectId: req.body.projectId || null, matches, policy: { title: policy.title, url: policy.url, status: policy.status, excerpt: (policy.snapshot || '').slice(0, 1200) }, currentStatus: ev?.status || null, findings: ev?.findings || [] });
  audit(req.user.email, 'rejection.import', out.id); emit('rejection'); return out;
}));
app.post('/api/rejections/:id/appeal', perm('project.write'), wrap((req) => {
  const r = need(get('rejection', req.params.id));
  if (r.projectId) access(req, r.projectId);
  const evidence = str(req.body.evidence, 3000).trim();
  if (!req.body.confirm || evidence.length < 30) throw new HttpError(400, 'An appeal needs your confirmation that the decision was mistaken and concrete evidence (30+ characters).');
  if (r.projectId && evaluateProject(r.projectId).status === 'Prohibited') throw new HttpError(409, 'No appeal prepared: our own screening classifies this project as Prohibited.');
  const appeal = `Subject: Request for review of ad rejection\n\nPlatform: ${r.platform}\nNotice received:\n${r.notice}\n\nWe believe this decision may be mistaken. Supporting facts:\n${evidence}\n\nRelevant policy: ${r.policy.title} ${r.policy.url}\n\nPlease re-review the ad. If it still does not comply, please identify the specific element so we can correct it.\n`;
  return put('rejection', { ...r, appeal });
}));

/* ---------- translations ---------- */
export const LANGS = ['en', 'bn', 'hi', 'ar', 'ur', 'es', 'pt'];
app.get('/api/translations', wrap((req) => scoped(req, list('translation'))));
app.put('/api/translations/:projectId/:lang', wrap((req) => {
  const { projectId, lang } = req.params;
  access(req, projectId);
  if (!LANGS.includes(lang)) throw new HttpError(400, 'Unsupported language');
  const id = `tr_${projectId}_${lang}`;
  const cur = get('translation', id);
  if (req.body.review) {
    if (!can(req.user, 'review.decide')) throw new HttpError(403, 'Only reviewers can mark a translation reviewed');
    need(cur, 'Save a translation first', 409);
    audit(req.user.email, 'translation.reviewed', id);
    const o = put('translation', { ...cur, status: 'reviewed', reviewedBy: req.user.name }); emit('translation'); return o;
  }
  if (!can(req.user, 'project.write')) throw new HttpError(403, 'Not permitted');
  const o = put('translation', { id, projectId, lang, ...Object.fromEntries(['headline', 'body', 'cta', 'disclosure'].map((k) => [k, str(req.body[k])])), status: 'draft' });
  emit('translation'); return o;
}));
app.delete('/api/translations/:id', perm('project.write'), wrap((req) => { const t = need(get('translation', req.params.id)); access(req, t.projectId); del('translation', t.id); emit('translation'); }));

/* ---------- agents ---------- */
app.get('/api/agents', wrap((req) => ({ agents: list('agent').reverse(), skills: SKILLS, freeOnly: freeOnly(),
  // Results without a project belong to the person who ran them; security and integration output is admin-only.
  executions: scoped(req, list('execution')).filter((x) => ['owner', 'admin'].includes(req.user.role) || (!x.restricted && (x.projectId || x.userId === req.user.id))).slice(0, 100), models: { text: availableModels('text'), image: availableModels('image'), voice: availableModels('voice') } })));
app.put('/api/agents/:id', adminOnly, wrap((req) => {
  const a = need(get('agent', req.params.id));
  const patch = pickKeys(req.body, ['enabled', 'provider', 'model', 'instructions', 'inputFormat', 'outputFormat', 'monthlyCallLimit', 'maxTokens', 'retries', 'permissions', 'onError']);
  if ('maxTokens' in patch) patch.maxTokens = Math.min(8000, Math.max(100, +patch.maxTokens || 1500));
  if ('retries' in patch) patch.retries = Math.min(3, Math.max(0, +patch.retries || 0));
  if ('monthlyCallLimit' in patch) patch.monthlyCallLimit = Math.max(0, +patch.monthlyCallLimit || 0);
  const out = put('agent', { ...a, ...patch }); audit(req.user.email, 'agent.update', a.id); emit('agent'); return out;
}));
app.post('/api/agents/:key/run', wrap(async (req) => {
  // Local tools are open to creators and reviewers; a paid model call additionally needs the 'ai' permission.
  if (!can(req.user, 'ai') && !can(req.user, 'review.decide')) throw new HttpError(403, `Your role (${req.user.role}) lacks permission to run agents`);
  if (req.body.approvePaid === true && !can(req.user, 'ai')) throw new HttpError(403, 'Your role lacks permission: ai');
  limit('agent:' + req.user.id, 60);
  if (req.body.projectId) access(req, req.body.projectId);
  return { output: await runAgent(req.params.key, { projectId: req.body.projectId, prompt: str(req.body.prompt), approved: req.body.approvePaid === true, user: req.user }) };
}));

/* ---------- AI media ---------- */
app.post('/api/ai/image', perm('ai'), wrap(async (req) => {
  const p = access(req, req.body.projectId);
  if (p.category === 'gambling' && !evaluateProject(p.id, { skip: ['landing', 'translations'] }).eligible) throw new HttpError(403, 'Regulated generation is locked until all verifications pass.');
  const prompt = str(req.body.prompt, 3000);
  let source;
  if (req.body.sourceAssetId) { const a = need(get('asset', req.body.sourceAssetId)); if (a.projectId) access(req, a.projectId); source = { mime: a.mime, buffer: fs.readFileSync(path.join(DATA, 'media', a.id)) }; }
  const buf = await generateImage({ provider: req.body.provider, model: req.body.model, user: req.user, agentId: 'agent_image', approved: req.body.approvePaid === true }, prompt, source);
  return storeAsset(buf, { name: 'AI: ' + prompt.slice(0, 60), origin: 'ai-generated', license: `Generated by ${req.body.model}; subject to provider terms`, projectId: p.id, parentId: req.body.sourceAssetId }, req.user);
}));
app.post('/api/ai/voice', perm('ai'), wrap(async (req) => {
  const p = access(req, req.body.projectId);
  if (p.category === 'gambling' && !evaluateProject(p.id, { skip: ['landing', 'translations'] }).eligible) throw new HttpError(403, 'Regulated generation is locked until all verifications pass.');
  const buf = await generateVoice({ model: req.body.model, user: req.user, agentId: 'agent_voice', approved: req.body.approvePaid === true }, str(req.body.text), str(req.body.voice, 20) || 'alloy');
  return storeAsset(buf, { name: 'Voiceover: ' + str(req.body.text, 40), origin: 'ai-generated', license: 'AI voice; subject to provider terms. Disclose synthetic voice where required.', projectId: p.id }, req.user);
}));
app.post('/api/ai/assistant', perm('ai'), wrap(async (req) => ({ answer: await generateText({ provider: req.body.provider, model: req.body.model, user: req.user, approved: req.body.approvePaid === true }, 'You help with truthful, lawful advertising. Never help evade platform review or law. Never claim approval.', str(req.body.question), 800) })));

/* ---------- integrations ---------- */
app.get('/api/integrations', wrap(() => ({ providers: publicStatus(), usage: list('usage').slice(0, 100) })));
app.put('/api/integrations/:id', adminOnly, wrap((req) => { need(PROVIDERS[req.params.id]); saveCredentials(req.params.id, req.body); audit(req.user.email, 'integration.save', req.params.id); emit('integration'); }));
app.post('/api/integrations/:id/test', adminOnly, wrap(async (req) => {
  need(PROVIDERS[req.params.id]);
  if (['webhook', 'mcp'].includes(req.params.id) && !req.body.confirm) throw new HttpError(400, 'Testing sends an external request; confirmation required');
  audit(req.user.email, 'integration.test', req.params.id);
  try { const models = await testConnection(req.params.id); return { models: models.length }; }
  catch (e) { throw new HttpError(502, e.message); }
  finally { emit('integration'); }
}));
app.delete('/api/integrations/:id', adminOnly, wrap((req) => { del('integration', 'int_' + req.params.id); audit(req.user.email, 'integration.remove', req.params.id); emit('integration'); }));

/* ---------- workflows ---------- */
app.get('/api/workflows', wrap((req) => ({ workflows: list('workflow'), runs: scoped(req, list('run')).slice(0, 30), templates: TEMPLATES })));
app.post('/api/workflows', perm('workflow.write'), wrap((req) => {
  validateGraph(req.body.graph);
  const w = put('workflow', { name: str(req.body.name, 100) || 'Untitled workflow', graph: req.body.graph, versions: [] });
  audit(req.user.email, 'workflow.create', w.id); emit('workflow'); return w;
}));
app.put('/api/workflows/:id', perm('workflow.write'), wrap((req) => {
  const w = need(get('workflow', req.params.id));
  validateGraph(req.body.graph);
  const versions = JSON.stringify(w.graph) === JSON.stringify(req.body.graph) ? w.versions : [{ at: now(), by: req.user.name, graph: w.graph }, ...w.versions].slice(0, 20);
  const out = put('workflow', { ...w, name: str(req.body.name || w.name, 100), graph: req.body.graph, versions });
  audit(req.user.email, 'workflow.update', w.id); emit('workflow'); return out;
}));
app.delete('/api/workflows/:id', perm('workflow.write'), wrap((req) => { del('workflow', req.params.id); audit(req.user.email, 'workflow.delete', req.params.id); emit('workflow'); }));
app.post('/api/runs', perm('run'), wrap((req) => { access(req, req.body.projectId); return startRun(req.body, req.user); }));
app.post('/api/runs/:id/stop', perm('run'), wrap((req) => {
  const r = need(get('run', req.params.id)); access(req, r.projectId);
  if (['running', 'waiting_approval'].includes(r.status)) {
    put('run', { ...r, status: 'stopped', busy: false });
    for (const rv of list('review')) if (rv.runId === r.id && rv.status === 'pending') put('review', { ...rv, status: 'cancelled' });
    audit(req.user.email, 'run.stop', r.id); emit('run');
  }
}));

/* ---------- dashboard, admin ---------- */
app.get('/api/dashboard', wrap((req) => {
  const projects = list('project').filter((p) => sees(req.user, p));
  const reviews = scoped(req, list('review'));
  const usage = list('usage');
  return {
    projects: projects.length,
    activeAgents: list('agent').filter((a) => a.enabled).length,
    assets: scoped(req, list('asset')).length,
    creatives: scoped(req, list('creative')).length,
    pendingReviews: reviews.filter((r) => r.status === 'pending').length,
    reviews: countBy(reviews, 'status'),
    licenses: countBy(list('license'), 'status'),
    authorizations: countBy(list('authorization'), 'status'),
    policies: countBy(list('policy'), 'status'),
    integrations: publicStatus().map(({ id, name, status }) => ({ id, name, status })),
    usage: { calls: usage.length, tokens: usage.reduce((s, u) => s + (u.tokens || 0), 0), byModel: countBy(usage, 'model') },
    statuses: countBy(projects.map((p) => ({ s: evaluateProject(p.id).status })), 's'),
    timeline: projects.slice(0, 8).map((p) => ({ id: p.id, name: p.name, created: p.created, updated: p.updated })),
    approvals: reviews.filter((r) => r.status !== 'pending').slice(0, 8),
    exports: scoped(req, list('export')).slice(0, 8),
    activity: db.prepare(`SELECT seq,at,actor,action,target FROM audit ${['owner', 'admin'].includes(req.user.role) ? '' : 'WHERE actor=?'} ORDER BY seq DESC LIMIT 12`).all(...(['owner', 'admin'].includes(req.user.role) ? [] : [req.user.email])),
    emergencyStop: settings().emergencyStop,
    freeOnly: freeOnly(),
  };
}));
app.get('/api/users', adminOnly, wrap(() => db.prepare('SELECT * FROM users ORDER BY created').all().map(publicUser)));
app.post('/api/users', adminOnly, wrap((req) => {
  if (req.body.role === 'owner' && req.user.role !== 'owner') throw new HttpError(403, 'Only an owner can create owners');
  const u = createUser(req.body); audit(req.user.email, 'user.create', u.id, u.role); return publicUser(u);
}));
app.put('/api/users/:id', adminOnly, wrap((req) => {
  const u = need(db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id));
  const role = req.body.role ?? u.role, active = req.body.active ?? !!u.active;
  if (!PERMS[role]) throw new HttpError(400, 'Unknown role');
  if ((u.role === 'owner' || role === 'owner') && req.user.role !== 'owner') throw new HttpError(403, 'Only an owner can change owners');
  if (u.id === req.user.id && (role !== u.role || !active)) throw new HttpError(400, 'You cannot demote or disable yourself');
  db.prepare('UPDATE users SET role=?, active=? WHERE id=?').run(role, active ? 1 : 0, u.id);
  if (!active || role !== u.role) db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
  audit(req.user.email, 'user.update', u.id, `${role} active=${active}`);
}));
app.get('/api/admin', adminOnly, wrap(() => ({
  settings: settings(), chain: verifyAudit(),
  audit: db.prepare('SELECT * FROM audit ORDER BY seq DESC LIMIT 200').all(),
  health: { uptimeSec: Math.round(process.uptime()), memoryMB: Math.round(process.memoryUsage().rss / MB), node: process.version, database: db.pragma('integrity_check', { simple: true }), mediaFiles: fs.readdirSync(path.join(DATA, 'media')).length, keySource: process.env.TITANX_SECRET ? 'environment' : 'local key file (set TITANX_SECRET in production)', failedLogins24h: db.prepare("SELECT COUNT(*) n FROM audit WHERE action='login.failed' AND at>?").get(new Date(Date.now() - 864e5).toISOString()).n, sessions: db.prepare('SELECT COUNT(*) n FROM sessions WHERE expires>?').get(Date.now()).n },
})));
app.put('/api/admin/settings', adminOnly, wrap((req) => {
  const s = settings();
  const next = { ...s, emergencyStop: req.body.emergencyStop ?? s.emergencyStop, dailyPaidCalls: Math.max(0, Number(req.body.dailyPaidCalls ?? s.dailyPaidCalls) || 0) };
  put('settings', next); audit(req.user.email, next.emergencyStop ? 'settings.STOP' : 'settings.update'); emit('settings');
}));
app.get('/api/admin/export', adminOnly, wrap((req) => {
  const types = ['project', 'creative', 'asset', 'review', 'license', 'authorization', 'jurisdiction', 'policy', 'audit_report', 'rejection', 'translation', 'workflow', 'run', 'export', 'agent', 'execution', 'usage'];
  audit(req.user.email, 'data.export');
  return { exportedAt: now(), ...Object.fromEntries(types.map((t) => [t, list(t).map(({ token, ...x }) => x)])), auditLog: db.prepare('SELECT * FROM audit').all() };
}));

ultraRoutes(app, { wrap, adminOnly, publicUser, can });

app.use('/api', (_q, _r, next) => next(new HttpError(404, 'Unknown API route')));

// Media URLs carry a per-asset capability token so <img>/<audio> tags work without headers.
app.get('/media/:id', (req, res) => {
  const a = get('asset', req.params.id);
  if (!a || req.query.t !== a.token) return res.sendStatus(404);
  res.type(a.mime).set('content-security-policy', "default-src 'none'; sandbox").sendFile(path.resolve(DATA, 'media', a.id), { dotfiles: 'allow' });
});

const dist = path.resolve('dist');
app.use(express.static(dist));
app.get('/{*splat}', (_q, res) => res.sendFile(path.join(dist, 'index.html')));

app.use((err, _req, res, _next) => {
  const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : /NOT CONNECTED|approval|limit reached|Emergency/.test(err.message) ? 409 : 500);
  if (status === 500) console.error(err);
  if (!res.headersSent) res.status(status).json({ error: status === 500 ? 'Internal error: ' + err.message : err.message });
});
