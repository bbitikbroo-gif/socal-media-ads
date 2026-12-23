import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const DATA = process.env.TITANX_DATA || path.resolve('data');
for (const d of ['', 'media', 'exports']) fs.mkdirSync(path.join(DATA, d), { recursive: true });

export const db = new Database(path.join(DATA, 'titanx.db'));
db.pragma('journal_mode = WAL');
db.exec(`
CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY, type TEXT NOT NULL, data TEXT NOT NULL, created TEXT, updated TEXT);
CREATE INDEX IF NOT EXISTS records_type ON records(type);
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE, name TEXT, role TEXT, hash TEXT, active INTEGER DEFAULT 1, created TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id TEXT, expires INTEGER);
CREATE TABLE IF NOT EXISTS audit(seq INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, actor TEXT, action TEXT, target TEXT, detail TEXT, prev TEXT, hash TEXT);
`);

export const now = () => new Date().toISOString();
export const uid = (p = 'r') => p + '_' + crypto.randomBytes(8).toString('hex');
export const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

const row = (r) => r && { ...JSON.parse(r.data), id: r.id, created: r.created, updated: r.updated };
export const list = (type) => db.prepare('SELECT * FROM records WHERE type=? ORDER BY created DESC, rowid DESC').all(type).map(row);
export const get = (type, id) => row(db.prepare('SELECT * FROM records WHERE type=? AND id=?').get(type, String(id ?? '')));
export function put(type, obj) {
  const { id = uid(type.slice(0, 3)), created, updated, ...data } = obj;
  const t = now();
  db.prepare(`INSERT INTO records(id,type,data,created,updated) VALUES(?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET data=excluded.data, updated=excluded.updated WHERE records.type=excluded.type`)
    .run(id, type, JSON.stringify(data), created || t, t);
  return get(type, id);
}
export const del = (type, id) => db.prepare('DELETE FROM records WHERE type=? AND id=?').run(type, id).changes;

// Append-only, hash-chained audit trail.
export function audit(actor, action, target = '', detail = '') {
  const prev = db.prepare('SELECT hash FROM audit ORDER BY seq DESC LIMIT 1').get()?.hash || 'genesis';
  const at = now();
  const hash = sha([prev, at, actor, action, target, detail].join('|'));
  db.prepare('INSERT INTO audit(at,actor,action,target,detail,prev,hash) VALUES(?,?,?,?,?,?,?)').run(at, actor, action, target, detail, prev, hash);
}
export function verifyAudit() {
  let prev = 'genesis';
  for (const r of db.prepare('SELECT * FROM audit ORDER BY seq').iterate()) {
    if (r.prev !== prev || r.hash !== sha([prev, r.at, r.actor, r.action, r.target, r.detail].join('|'))) return { ok: false, brokenAt: r.seq };
    prev = r.hash;
  }
  return { ok: true };
}

// FREE ONLY is the default. It cannot be changed from the UI or API: only the server operator can, at start-up.
export const freeOnly = () => process.env.TITANX_ALLOW_PAID !== '1';

export const settings = () => get('settings', 'settings') || { id: 'settings', emergencyStop: false, dailyPaidCalls: 50 };

/* Credential encryption: AES-256-GCM. TITANX_SECRET is preferred; otherwise a local key file is generated. */
let key;
function masterKey() {
  if (key) return key;
  if (process.env.TITANX_SECRET) return (key = crypto.createHash('sha256').update(process.env.TITANX_SECRET).digest());
  const f = path.join(DATA, 'secret.key');
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(32), { mode: 0o600 });
  return (key = fs.readFileSync(f));
}
export function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', masterKey(), iv);
  const enc = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
}
export function decrypt(blob) {
  const [iv, tag, enc] = blob.split('.').map((s) => Buffer.from(s, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', masterKey(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}
