// ULTRA 2.0 Super Admin Panel API. Real TITAN X data only — no mock analytics.
// Social-platform features without a data source (livestreams, monetization, payouts)
// return a defined integration spec instead of fake numbers.
import { db, DATA, list, get, put, del, audit, verifyAudit, settings, freeOnly } from './db.js';
import { HttpError, need, countBy } from './core.js';
import { publicStatus } from './providers.js';
import fs from 'node:fs';
import path from 'node:path';

const MB = 1024 * 1024;
const day = (s) => (s ? String(s).slice(0, 10) : '—');

const ultraHits = new Map();
function ultraLimit(key, max) {
  const t = Date.now();
  const arr = (ultraHits.get(key) || []).filter((x) => t - x < 60000);
  if (arr.length >= max) throw new HttpError(429, 'Too many requests, wait a minute');
  arr.push(t); ultraHits.set(key, arr);
}
const dirSize = (dir) => { let n = 0; try { for (const f of fs.readdirSync(dir)) { try { n += fs.statSync(path.join(dir, f)).size; } catch {} } } catch {} return n; };
const series = (days, fn) => Array.from({ length: days }, (_, i) => { const d = new Date(Date.now() - (days - 1 - i) * 864e5); return { date: d.toISOString().slice(0, 10), value: fn(d.toISOString().slice(0, 10)) }; });

export function ultraRoutes(app, { wrap, adminOnly, publicUser, can }) {
  // ---------- Executive dashboard (real counts) ----------
  app.get('/api/ultra/dashboard', adminOnly, wrap(() => {
    const users = db.prepare('SELECT * FROM users').all();
    const projects = list('project'), creatives = list('creative'), assets = list('asset');
    const reviews = list('review'), exports = list('export'), executions = list('execution');
    const auditCount = db.prepare('SELECT COUNT(*) n FROM audit').get().n;
    const today = new Date().toISOString().slice(0, 10);
    const newToday = users.filter((u) => String(u.created || '').slice(0, 10) === today).length;
    const pendingReviews = reviews.filter((r) => r.status === 'pending').length;
    const videos = creatives.filter((c) => c.kind === 'video');
    const storageBytes = dirSize(path.join(DATA, 'media')) + dirSize(path.join(DATA, 'exports'));
    const growth = (arr, key = 'created') => {
      const cut = new Date(Date.now() - 30 * 864e5).toISOString();
      const recent = arr.filter((x) => String(x[key] || '') >= cut).length;
      const prev = arr.filter((x) => String(x[key] || '') < cut && String(x[key] || '') >= new Date(Date.now() - 60 * 864e5).toISOString()).length;
      return prev ? Math.round((recent - prev) / prev * 100) : (recent ? 100 : 0);
    };
    return {
      stats: {
        users: users.length, activeUsers: users.filter((u) => u.active).length, newToday,
        creators: users.filter((u) => ['creative', 'owner', 'admin'].includes(u.role)).length,
        projects: projects.length, creatives: creatives.length, videos: videos.length, images: creatives.filter((c) => c.kind === 'image').length,
        assets: assets.length, pendingReviews, exports: exports.length, agentRuns: executions.length,
        auditEvents: auditCount, sessions: db.prepare('SELECT COUNT(*) n FROM sessions WHERE expires>?').get(Date.now()).n,
        storageMB: +(storageBytes / MB).toFixed(1),
      },
      growth: { users: growth(users), projects: growth(projects), creatives: growth(creatives), exports: growth(exports) },
      charts: {
        users: series(14, (d) => users.filter((u) => String(u.created || '').slice(0, 10) <= d).length),
        projects: series(14, (d) => projects.filter((x) => String(x.created || '').slice(0, 10) <= d).length),
        creatives: series(14, (d) => creatives.filter((x) => String(x.created || '').slice(0, 10) <= d).length),
        exports: series(14, (d) => exports.filter((x) => String(x.created || '').slice(0, 10) <= d).length),
      },
      byRole: countBy(users, 'role'), byCreativeKind: countBy(creatives, 'kind'), byReviewStatus: countBy(reviews, 'status'),
      recentAudit: db.prepare('SELECT * FROM audit ORDER BY seq DESC LIMIT 8').all(),
    };
  }));

  // ---------- User management ----------
  app.get('/api/ultra/users', adminOnly, wrap((req) => {
    ultraLimit('ultra:' + req.user.id, 60);
    const q = String(req.query.q || '').toLowerCase(), role = req.query.role, status = req.query.status;
    const sort = req.query.sort || 'created', dir = req.query.dir === 'asc' ? 1 : -1;
    let rows = db.prepare('SELECT * FROM users').all().map(publicUser);
    if (q) rows = rows.filter((u) => [u.name, u.email, u.id].join(' ').toLowerCase().includes(q));
    if (role) rows = rows.filter((u) => u.role === role);
    if (status === 'active') rows = rows.filter((u) => u.active);
    if (status === 'suspended') rows = rows.filter((u) => !u.active);
    rows.sort((a, b) => { const av = a[sort] ?? '', bv = b[sort] ?? ''; return av < bv ? -1 * dir : av > bv ? 1 * dir : 0; });
    const page = Math.max(1, Number(req.query.page || 1)), pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 25)));
    const total = rows.length, start = (page - 1) * pageSize;
    return { rows: rows.slice(start, start + pageSize), total, page, pageSize, pages: Math.ceil(total / pageSize) };
  }));
  app.put('/api/ultra/users/:id', adminOnly, wrap((req) => {
    const u = need(db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id));
    const { role, active, resetSessions } = req.body || {};
    if (role !== undefined) {
      if (!['owner', 'admin', 'creative', 'reviewer', 'viewer'].includes(role)) throw new HttpError(400, 'Unknown role');
      if ((u.role === 'owner' || role === 'owner') && req.user.role !== 'owner') throw new HttpError(403, 'Only an owner can change owners');
      if (u.id === req.user.id && role !== u.role) throw new HttpError(400, 'You cannot change your own role');
    }
    if (active !== undefined && u.id === req.user.id && !active) throw new HttpError(400, 'You cannot suspend yourself');
    const nextRole = role ?? u.role, nextActive = active ?? !!u.active;
    db.prepare('UPDATE users SET role=?, active=? WHERE id=?').run(nextRole, nextActive ? 1 : 0, u.id);
    if (!nextActive || resetSessions) db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
    audit(req.user.email, 'ultra.user.update', u.id, `role=${nextRole} active=${nextActive} resetSessions=${!!resetSessions}`);
    return publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(u.id));
  }));

  app.delete('/api/ultra/users/:id', adminOnly, wrap((req) => {
    const u = need(db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id));
    if (u.id === req.user.id) throw new HttpError(400, 'You cannot delete yourself');
    if (u.role === 'owner' && req.user.role !== 'owner') throw new HttpError(403, 'Only an owner can delete an owner');
    const force = req.query.force === 'true';
    if (!force) {
      const owned = db.prepare('SELECT COUNT(*) n FROM records WHERE data LIKE ?').all(`%"ownerId":"${u.id}"%`).reduce((s, r) => s + r.n, 0);
      if (owned > 0) throw new HttpError(409, `User owns ${owned} record(s). Reassign or delete them first, or use ?force=true`);
    }
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
    db.prepare('DELETE FROM users WHERE id=?').run(u.id);
    audit(req.user.email, 'ultra.user.delete', u.id, u.email);
    return { deleted: u.id };
  }));

  // ---------- Announcements (admin creates, all users read) ----------
  app.get('/api/ultra/announcements', adminOnly, wrap(() => list('announcement').reverse()));
  app.post('/api/ultra/announcements', adminOnly, wrap((req) => {
    const title = String(req.body.title || '').trim().slice(0, 120), body = String(req.body.body || '').trim().slice(0, 2000);
    if (!title || !body) throw new HttpError(400, 'Title and body are required');
    const a = put('announcement', { title, body, by: req.user.email, created: new Date().toISOString() });
    audit(req.user.email, 'ultra.announcement.create', a.id, title);
    return a;
  }));
  app.delete('/api/ultra/announcements/:id', adminOnly, wrap((req) => {
    need(get('announcement', req.params.id)); del('announcement', req.params.id);
    audit(req.user.email, 'ultra.announcement.delete', req.params.id);
  }));
  app.get('/api/announcements', wrap(() => list('announcement').reverse().slice(0, 5)));

  // ---------- Reports (rejection notices = real user reports) ----------
  app.get('/api/ultra/reports', adminOnly, wrap(() => list('rejection').reverse().map((r) => ({ id: r.id, project: get('project', r.projectId)?.name || r.projectId, platform: r.platform, areas: r.matches.map((m) => m.area), created: r.created, appeal: !!r.appeal }))));

  // ---------- Content management (studio creatives + assets) ----------
  app.get('/api/ultra/content', adminOnly, wrap((req) => {
    ultraLimit('ultra:' + req.user.id, 60);
    const q = String(req.query.q || '').toLowerCase(), kind = req.query.kind;
    const sort = req.query.sort || 'updated', dir = req.query.dir === 'asc' ? 1 : -1;
    let rows = list('creative').map((c) => ({ id: c.id, name: c.name, kind: c.kind, projectId: c.projectId, project: get('project', c.projectId)?.name || '—', updated: c.updated, scenes: c.doc?.scenes?.length || 0, layers: c.doc?.layers?.length || 0 }));
    if (q) rows = rows.filter((c) => c.name.toLowerCase().includes(q));
    if (kind) rows = rows.filter((c) => c.kind === kind);
    rows.sort((a, b) => { const av = a[sort] ?? '', bv = b[sort] ?? ''; return av < bv ? -1 * dir : av > bv ? 1 * dir : 0; });
    const page = Math.max(1, Number(req.query.page || 1)), pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 25)));
    const total = rows.length, start = (page - 1) * pageSize;
    const assets = list('asset').map((a) => ({ id: a.id, name: a.name, kind: 'asset', mime: a.mime, license: a.license || 'NOT RECORDED', project: get('project', a.projectId)?.name || '—', updated: a.updated }));
    return { creatives: rows.slice(start, start + pageSize), total, page, pageSize, pages: Math.ceil(total / pageSize), assets };
  }));

  // ---------- Moderation queue (real reviews) ----------
  app.get('/api/ultra/moderation', adminOnly, wrap(() => {
    const rows = list('review').map((r) => ({ id: r.id, project: get('project', r.projectId)?.name || r.projectId, by: r.requestedByName, status: r.status, created: r.created, decidedBy: r.decidedByName || '—', regulated: !!r.evaluation?.regulated }));
    return { pending: rows.filter((r) => r.status === 'pending'), decided: rows.filter((r) => r.status !== 'pending').slice(0, 50) };
  }));

    // ---------- Moderation actions (approve/reject from Ultra) ----------
  app.post('/api/ultra/moderation/:id/decide', adminOnly, wrap(async (req) => {
    const r = need(get('review', req.params.id));
    if (r.status !== 'pending') throw new HttpError(409, 'Already decided');
    const decision = req.body.decision === 'approved' ? 'approved' : 'rejected';
    const notes = String(req.body.notes || '').trim().slice(0, 2000);
    if (decision === 'rejected' && !notes) throw new HttpError(400, 'Give a reason for rejection');
    if (decision === 'approved') {
      const { exportGate } = await import('./core.js');
      const gate = exportGate(r.projectId, r.creativeId);
      if (gate.hash !== r.hash) throw new HttpError(409, 'Content changed since submission. Ask the creator to resubmit.');
      if (!gate.evaluation.eligible) throw new HttpError(409, `Cannot approve: ${gate.evaluation.status}`);
      if (gate.evaluation.regulated && r.requestedBy === req.user.id) throw new HttpError(403, 'Separation of duties: regulated material must be approved by someone other than the submitter.');
    }
    const out = put('review', { ...r, status: decision, notes, decidedBy: req.user.id, decidedByName: req.user.name, decidedAt: new Date().toISOString() });
    audit(req.user.email, 'ultra.moderation.' + decision, r.id, notes);
    const { emit } = await import('./core.js');
    emit('review');
    if (r.runId) { const { advance } = await import('./workflow.js'); await advance(r.runId, db.prepare('SELECT * FROM users WHERE id=?').get(get('run', r.runId)?.userId) || req.user); }
    return out;
  }));

// ---------- Audit logs (append-only, searchable) ----------
  app.get('/api/ultra/audit', adminOnly, wrap((req) => {
    ultraLimit('ultra:' + req.user.id, 60);
    const q = String(req.query.q || '').toLowerCase(), action = req.query.action;
    let rows = db.prepare('SELECT * FROM audit ORDER BY seq DESC').all();
    if (q) rows = rows.filter((r) => [r.actor, r.action, r.target, r.detail].join(' ').toLowerCase().includes(q));
    if (action) rows = rows.filter((r) => r.action === action);
    const page = Math.max(1, Number(req.query.page || 1)), pageSize = Math.min(500, Math.max(1, Number(req.query.pageSize || 50)));
    const total = rows.length, start = (page - 1) * pageSize;
    const actions = [...new Set(db.prepare('SELECT DISTINCT action FROM audit').all().map((r) => r.action))].sort();
    return { rows: rows.slice(start, start + pageSize), total, page, pageSize, pages: Math.ceil(total / pageSize), actions, chain: verifyAudit() };
  }));

  // ---------- Security center ----------
  app.get('/api/ultra/security', adminOnly, wrap(() => {
    const chain = verifyAudit();
    return {
      chain, integrity: db.prepare('PRAGMA integrity_check').get().integrity_check,
      failedLogins24h: db.prepare("SELECT COUNT(*) n FROM audit WHERE action='login.failed' AND at>?").get(new Date(Date.now() - 864e5).toISOString()).n,
      sessions: db.prepare('SELECT COUNT(*) n FROM sessions WHERE expires>?').get(Date.now()).n,
      emergencyStop: settings().emergencyStop, freeOnly: freeOnly(),
      keySource: process.env.TITANX_SECRET ? 'environment' : 'local key file (set TITANX_SECRET in production)',
      users: db.prepare('SELECT role, COUNT(*) n FROM users GROUP BY role').all(),
      recentEvents: db.prepare('SELECT * FROM audit ORDER BY seq DESC LIMIT 15').all(),
    };
  }));

  // ---------- System monitoring ----------
  app.get('/api/ultra/system', adminOnly, wrap(() => {
    const storageBytes = dirSize(path.join(DATA, 'media')) + dirSize(path.join(DATA, 'exports'));
    return {
      uptimeSec: Math.round(process.uptime()), node: process.version,
      memoryMB: Math.round(process.memoryUsage().rss / MB), heapMB: Math.round(process.memoryUsage().heapUsed / MB),
      database: db.prepare('PRAGMA integrity_check').get().integrity_check,
      records: db.prepare('SELECT COUNT(*) n FROM records').get().n, users: db.prepare('SELECT COUNT(*) n FROM users').get().n,
      auditEvents: db.prepare('SELECT COUNT(*) n FROM audit').get().n,
      mediaFiles: (() => { try { return fs.readdirSync(path.join(DATA, 'media')).length; } catch { return 0; } })(),
      storageMB: +(storageBytes / MB).toFixed(1),
      integrations: publicStatus(),
      supabase: {
        configured: !!process.env.VITE_SUPABASE_URL && !!process.env.VITE_SUPABASE_ANON_KEY,
        projectRef: 'kritltyrvplhhnqcqshe',
        url: process.env.VITE_SUPABASE_URL || 'not configured',
      },
    };
  }));

  // ---------- Platform settings ----------
  app.get('/api/ultra/settings', adminOnly, wrap(() => settings()));
  app.put('/api/ultra/settings', adminOnly, wrap((req) => {
    const s = settings();
    const next = {
      ...s,
      platformName: String(req.body.platformName ?? s.platformName ?? 'ARe TITAN X').slice(0, 80),
      emergencyStop: req.body.emergencyStop ?? s.emergencyStop,
      dailyPaidCalls: Math.max(0, Number(req.body.dailyPaidCalls ?? s.dailyPaidCalls) || 0),
      maintenanceMode: req.body.maintenanceMode ?? s.maintenanceMode ?? false,
    };
    put('settings', next); audit(req.user.email, 'ultra.settings.update'); return next;
  }));

  // ---------- Finance & livestream: defined integration layers (no data source yet) ----------
  const stub = (name, needs) => ({ status: 'NOT CONNECTED', name, needs, note: 'No data source is connected. TITAN X does not collect this data, so no numbers are shown. Connect the source below to activate this module.' });
  app.get('/api/ultra/finance', adminOnly, wrap(() => stub('Finance & Monetization', [
    'Payment provider account (Stripe / local gateway) with webhook signing secret',
    'Revenue tables: transactions, payouts, refunds, chargebacks',
    'Creator revenue-share rules and commission configuration',
    'Server-side payout authorization (never client-side)',
  ])));
  app.get('/api/ultra/livestream', adminOnly, wrap(() => stub('Livestream Control', [
    'Streaming ingest (RTMP/WebRTC) with stream keys per creator',
    'Realtime channel (WebSocket) for live chat and viewer counts',
    'Livestream records: streams, chat events, gifts, reports',
    'Moderation hooks: disable chat, restrict stream, end stream',
  ])));
  app.get('/api/ultra/social', adminOnly, wrap(() => stub('Social Graph (followers, views, engagement)', [
    'Public-facing social app with follows, likes, comments, views tables',
    'View/like event pipeline with deduplication',
    'Creator verification and monetization eligibility records',
  ])));
}
