import { useState } from 'react';
import { LayoutDashboard, Users as UsersIcon, Clapperboard, ShieldCheck, ScrollText, Lock, Activity, Settings2, Wallet, Radio, Share2, Menu, X, Download, Megaphone, Flag } from 'lucide-react';
import { api, useApi, useApp, saveBlob } from '../lib';
import '../ultra.css';

const NAV: [string, string, any][] = [
  ['dashboard', 'Executive Dashboard', LayoutDashboard],
  ['users', 'User Management', UsersIcon],
  ['content', 'Content Management', Clapperboard],
  ['moderation', 'Moderation Queue', ShieldCheck],
  ['reports', 'Reports', Flag],
  ['announcements', 'Announcements', Megaphone],
  ['audit', 'Audit Logs', ScrollText],
  ['security', 'Security Center', Lock],
  ['system', 'System Monitoring', Activity],
  ['settings', 'Platform Settings', Settings2],
  ['finance', 'Finance & Monetization', Wallet],
  ['livestream', 'Livestream Control', Radio],
  ['social', 'Social Graph', Share2],
];
const SECTIONS: [string, string[]][] = [
  ['Overview', ['dashboard', 'system']],
  ['User Control', ['users']],
  ['Content Control', ['content', 'moderation', 'reports']],
  ['Administration', ['security', 'audit', 'settings', 'announcements']],
  ['Integrations', ['finance', 'livestream', 'social']],
];

const Chart = ({ data, color }: { data: any[]; color: string }) => {
  if (!data?.length) return <div className="ultra-muted">No data yet.</div>;
  const max = Math.max(...data.map((d) => d.value), 1);
  const pts = data.map((d, i) => `${(i / (data.length - 1)) * 100},${100 - (d.value / max) * 92}`).join(' ');
  return <svg className="ultra-chart" viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points={pts} fill="none" stroke={color} strokeWidth="2.5" vectorEffect="non-scaling-stroke" /></svg>;
};

const Stat = ({ k, v, d, tone }: any) => (
  <div className="ultra-card"><div className="k">{k}</div><div className="v">{v}</div>{d && <div className={`d ${tone || ''}`}>{d}</div>}</div>
);

function Dashboard() {
  const { data } = useApi('/ultra/dashboard');
  if (!data) return <div className="ultra-skel" />;
  const s = data.stats, g = data.growth;
  const pct = (n: number) => <span className={n >= 0 ? 'up' : 'down'}>{n >= 0 ? '▲' : '▼'} {Math.abs(n)}% (30d)</span>;
  return <>
    <div className="ultra-grid ultra-cards">
      <Stat k="Total Users" v={s.users} d={pct(g.users)} />
      <Stat k="Active Users" v={s.activeUsers} />
      <Stat k="New Today" v={s.newToday} />
      <Stat k="Creators (staff)" v={s.creators} />
      <Stat k="Projects" v={s.projects} d={pct(g.projects)} />
      <Stat k="Creatives" v={s.creatives} d={pct(g.creatives)} />
      <Stat k="Videos" v={s.videos} />
      <Stat k="Images" v={s.images} />
      <Stat k="Assets" v={s.assets} />
      <Stat k="Pending Reviews" v={s.pendingReviews} />
      <Stat k="Exports" v={s.exports} d={pct(g.exports)} />
      <Stat k="Agent Runs" v={s.agentRuns} />
      <Stat k="Audit Events" v={s.auditEvents} />
      <Stat k="Active Sessions" v={s.sessions} />
      <Stat k="Storage" v={`${s.storageMB} MB`} />
    </div>
    <div className="ultra-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', marginTop: 14 }}>
      <div className="ultra-panel"><h3>User Growth (14d)</h3><Chart data={data.charts.users} color="#3B82F6" /></div>
      <div className="ultra-panel"><h3>Project Growth (14d)</h3><Chart data={data.charts.projects} color="#8B5CF6" /></div>
      <div className="ultra-panel"><h3>Creative Growth (14d)</h3><Chart data={data.charts.creatives} color="#06B6D4" /></div>
      <div className="ultra-panel"><h3>Exports (14d)</h3><Chart data={data.charts.exports} color="#10B981" /></div>
    </div>
    <div className="ultra-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', marginTop: 14 }}>
      <div className="ultra-panel"><h3>Users by Role</h3>{Object.entries(data.byRole).map(([k, v]: any) => <div key={k} className="ultra-row" style={{ justifyContent: 'space-between' }}><span>{k}</span><span className="ultra-badge info">{v}</span></div>)}</div>
      <div className="ultra-panel"><h3>Creatives by Kind</h3>{Object.entries(data.byCreativeKind).map(([k, v]: any) => <div key={k} className="ultra-row" style={{ justifyContent: 'space-between' }}><span>{k}</span><span className="ultra-badge info">{v}</span></div>)}</div>
      <div className="ultra-panel"><h3>Reviews by Status</h3>{Object.entries(data.byReviewStatus).map(([k, v]: any) => <div key={k} className="ultra-row" style={{ justifyContent: 'space-between' }}><span>{k}</span><span className="ultra-badge info">{v}</span></div>)}</div>
      <div className="ultra-panel"><h3>Recent Activity</h3>{data.recentAudit.map((r: any) => <div key={r.seq} className="ultra-muted" style={{ marginBottom: 4 }}>{r.at?.slice(0, 10)} · {r.actor} · {r.action}</div>)}</div>
    </div>
  </>;
}

function Users() {
  const { run, confirm } = useApp();
  const [q, setQ] = useState(''), [role, setRole] = useState(''), [status, setStatus] = useState('');
  const [page, setPage] = useState(1), [sort, setSort] = useState('created'), [dir, setDir] = useState('desc');
  const { data } = useApi(`/ultra/users?q=${encodeURIComponent(q)}&role=${role}&status=${status}&page=${page}&pageSize=25&sort=${sort}&dir=${dir}`);
  const rows = data?.rows || [];
  const act = async (u: any, patch: any, label: string) => {
    if (!(await confirm(`${label} for ${u.name} (${u.email})? This is recorded in the audit log.`))) return;
    await run(() => api(`/ultra/users/${u.id}`, 'PUT', patch), label);
  };
  return <>
    <div className="ultra-row" style={{ marginBottom: 10 }}>
      <input className="ultra-input" placeholder="Search name, email or ID…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
      <select className="ultra-select" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }}><option value="">All roles</option>{['owner', 'admin', 'creative', 'reviewer', 'viewer'].map((r) => <option key={r} value={r}>{r}</option>)}</select>
      <select className="ultra-select" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option></select>
      <select className="ultra-select" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}><option value="created">Joined</option><option value="name">Name</option><option value="email">Email</option><option value="role">Role</option></select>
      <select className="ultra-select" value={dir} onChange={(e) => { setDir(e.target.value); setPage(1); }}><option value="desc">Newest first</option><option value="asc">Oldest first</option></select>
    </div>
    <div className="ultra-panel" style={{ padding: 0, overflowX: 'auto' }}>
      <table className="ultra-table"><thead><tr><th>User</th><th>Role</th><th>Status</th><th>Joined</th><th>Actions</th></tr></thead>
        <tbody>{rows.map((u: any) => <tr key={u.id}>
          <td><b>{u.name}</b><div className="ultra-muted">{u.email}</div><div className="ultra-muted">{u.id}</div></td>
          <td><span className="ultra-badge info">{u.role}</span></td>
          <td><span className={`ultra-badge ${u.active ? 'ok' : 'bad'}`}>{u.active ? 'Active' : 'Suspended'}</span></td>
          <td className="ultra-muted">{u.created?.slice(0, 10)}</td>
          <td><div className="ultra-row">
            {u.active ? <button className="ultra-btn danger sm" onClick={() => act(u, { active: false }, 'Suspend account')}>Suspend</button> : <button className="ultra-btn sm" onClick={() => act(u, { active: true }, 'Restore account')}>Restore</button>}
            <button className="ultra-btn ghost sm" onClick={() => act(u, { resetSessions: true }, 'Reset sessions')}>Reset sessions</button>
            <button className="ultra-btn danger sm" onClick={async () => { if (!(await confirm(`Permanently delete ${u.name} (${u.email})? This cannot be undone.`))) return; if (await run(() => api(`/ultra/users/${u.id}?force=true`, 'DELETE'), 'User deleted')) { /* version bump refetches */ } }}>Delete</button>
            <select className="ultra-select" value={u.role} onChange={(e) => act(u, { role: e.target.value }, 'Change role')}><option value="owner">owner</option><option value="admin">admin</option><option value="creative">creative</option><option value="reviewer">reviewer</option><option value="viewer">viewer</option></select>
          </div></td>
        </tr>)}</tbody></table>
      {rows.length === 0 && <div className="ultra-muted" style={{ padding: 18 }}>No users match.</div>}
      {data && data.pages > 1 && <div className="ultra-row" style={{ marginTop: 10, justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="ultra-muted">Page {data.page} of {data.pages} · {data.total} users</span>
        <div className="ultra-row" style={{ gap: 6 }}>
          <button className="ultra-btn ghost sm" disabled={data.page === 1} onClick={() => setPage(data.page - 1)}>Prev</button>
          <button className="ultra-btn ghost sm" disabled={data.page >= data.pages} onClick={() => setPage(data.page + 1)}>Next</button>
        </div>
      </div>}
    </div>
  </>;
}

function Content() {
  const { run, confirm } = useApp();
  const [q, setQ] = useState(''), [kind, setKind] = useState('');
  const [page, setPage] = useState(1), [sort, setSort] = useState('updated'), [dir, setDir] = useState('desc');
  const { data } = useApi(`/ultra/content?q=${encodeURIComponent(q)}&kind=${kind}&page=${page}&pageSize=25&sort=${sort}&dir=${dir}`);
  const creatives = data?.creatives || [];
  return <>
    <div className="ultra-row" style={{ marginBottom: 10 }}>
      <input className="ultra-input" placeholder="Search content…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
      <select className="ultra-select" value={kind} onChange={(e) => { setKind(e.target.value); setPage(1); }}><option value="">All kinds</option><option value="video">Video</option><option value="image">Image</option></select>
      <select className="ultra-select" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}><option value="updated">Updated</option><option value="name">Name</option><option value="kind">Kind</option><option value="project">Project</option></select>
      <select className="ultra-select" value={dir} onChange={(e) => { setDir(e.target.value); setPage(1); }}><option value="desc">Newest first</option><option value="asc">Oldest first</option></select>
    </div>
    <div className="ultra-panel" style={{ padding: 0, overflowX: 'auto', marginBottom: 14 }}>
      <table className="ultra-table"><thead><tr><th>Creative</th><th>Kind</th><th>Project</th><th>Scenes / Layers</th><th>Updated</th><th></th></tr></thead>
        <tbody>{creatives.map((c: any) => <tr key={c.id}><td><b>{c.name}</b><div className="ultra-muted">{c.id}</div></td><td><span className="ultra-badge info">{c.kind}</span></td><td>{c.project}</td><td className="ultra-muted">{c.kind === 'video' ? `${c.scenes} scenes` : `${c.layers} layers`}</td><td className="ultra-muted">{c.updated?.slice(0, 10)}</td><td><button className="ultra-btn danger sm" onClick={async () => { if (await confirm(`Delete creative "${c.name}"?`)) await run(() => api(`/creatives/${c.id}`, 'DELETE'), 'Creative deleted'); }}>Delete</button></td></tr>)}</tbody></table>
      {creatives.length === 0 && <div className="ultra-muted" style={{ padding: 18 }}>No creatives match.</div>}
      {data && data.pages > 1 && <div className="ultra-row" style={{ marginTop: 10, justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="ultra-muted">Page {data.page} of {data.pages} · {data.total} creatives</span>
        <div className="ultra-row" style={{ gap: 6 }}>
          <button className="ultra-btn ghost sm" disabled={data.page === 1} onClick={() => setPage(data.page - 1)}>Prev</button>
          <button className="ultra-btn ghost sm" disabled={data.page >= data.pages} onClick={() => setPage(data.page + 1)}>Next</button>
        </div>
      </div>}
    </div>
    <div className="ultra-panel" style={{ padding: 0, overflowX: 'auto' }}>
      <h3>Assets</h3>
      <table className="ultra-table"><thead><tr><th>Asset</th><th>Type</th><th>Licence</th><th>Project</th><th>Updated</th><th>Actions</th></tr></thead>
        <tbody>{(data?.assets || []).map((a: any) => <tr key={a.id}><td><b>{a.name}</b><div className="ultra-muted">{a.id}</div></td><td className="ultra-muted">{a.mime}</td><td><span className={a.license === 'NOT RECORDED' ? 'ultra-badge warn' : 'ultra-badge ok'}>{a.license}</span></td><td>{a.project}</td><td className="ultra-muted">{a.updated?.slice(0, 10)}</td><td><div className="ultra-row">
          <button className="ultra-btn ghost sm" onClick={async () => { const n = prompt('New name', a.name); if (n) await run(() => api(`/assets/${a.id}`, 'PUT', { name: n }), 'Asset renamed'); }}>Edit</button>
          <button className="ultra-btn danger sm" onClick={async () => { if (await confirm(`Delete asset "${a.name}"?`)) await run(() => api(`/assets/${a.id}`, 'DELETE'), 'Asset deleted'); }}>Delete</button></div></td></tr>)}</tbody></table>
    </div>
  </>;
}

function Moderation() {
  const { run, confirm } = useApp();
  const { data } = useApi('/ultra/moderation');
  const decide = async (r: any, decision: 'approved' | 'rejected') => {
    const notes = decision === 'rejected' ? prompt('Reason for rejection:') : '';
    if (decision === 'rejected' && !notes) return;
    if (!(await confirm(`${decision} review for "${r.project}"?`))) return;
    await run(() => api(`/ultra/moderation/${r.id}/decide`, 'POST', { decision, notes }), `Review ${decision}`);
  };
  const Row = ({ r }: any) => <tr><td><b>{r.project}</b><div className="ultra-muted">{r.id}</div></td><td>{r.by}</td><td><span className={`ultra-badge ${r.status === 'pending' ? 'warn' : r.status === 'approved' ? 'ok' : 'bad'}`}>{r.status}</span></td><td className="ultra-muted">{r.created?.slice(0, 10)}</td><td className="ultra-muted">{r.decidedBy}</td><td>{r.regulated && <span className="ultra-badge info">regulated</span>}</td><td>{r.status === 'pending' ? <div className="ultra-row"><button className="ultra-btn sm" onClick={() => decide(r, 'approved')}>Approve</button><button className="ultra-btn danger sm" onClick={() => decide(r, 'rejected')}>Reject</button></div> : <span className="ultra-muted">—</span>}</td></tr>;
  return <>
    <div className="ultra-panel" style={{ padding: 0, overflowX: 'auto', marginBottom: 14 }}>
      <table className="ultra-table"><thead><tr><th>Project</th><th>Submitted by</th><th>Status</th><th>When</th><th>Decided by</th><th>Regulated</th><th>Action</th></tr></thead>
        <tbody>{(data?.pending || []).map((r: any) => <Row key={r.id} r={r} />)}</tbody></table>
      {data?.pending?.length === 0 && <div className="ultra-muted" style={{ padding: 18 }}>Queue empty. Decide reviews in Approvals & Exports.</div>}
    </div>
    <div className="ultra-panel" style={{ padding: 0, overflowX: 'auto' }}>
      <table className="ultra-table"><thead><tr><th>Project</th><th>Submitted by</th><th>Status</th><th>When</th><th>Decided by</th><th>Regulated</th><th>Action</th></tr></thead>
        <tbody>{(data?.decided || []).map((r: any) => <Row key={r.id} r={r} />)}</tbody></table>
    </div>
  </>;
}

function Audit() {
  const [q, setQ] = useState(''), [action, setAction] = useState('');
  const { data } = useApi(`/ultra/audit?q=${encodeURIComponent(q)}&action=${action}`);
  return <>
    <div className="ultra-row" style={{ marginBottom: 14 }}>
      <input className="ultra-input" placeholder="Search actor, action, target…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
      <select className="ultra-select" value={action} onChange={(e) => setAction(e.target.value)}><option value="">All actions</option>{(data?.actions || []).map((a: string) => <option key={a} value={a}>{a}</option>)}</select>
      <span className={`ultra-badge ${data?.chain?.ok ? 'ok' : 'bad'}`}>chain: {data?.chain?.ok ? 'intact' : 'BROKEN'}</span>
      <button className="ultra-btn ghost sm" onClick={() => saveBlob(new Blob([JSON.stringify(data?.rows || [], null, 2)], { type: 'application/json' }), 'audit-log.json')}><Download size={13} /> Export</button>
    </div>
    <div className="ultra-panel" style={{ padding: 0, overflowX: 'auto' }}>
      <table className="ultra-table"><thead><tr><th>#</th><th>When</th><th>Actor</th><th>Action</th><th>Target</th><th>Detail</th></tr></thead>
        <tbody>{(data?.rows || []).slice(0, 200).map((r: any) => <tr key={r.seq}><td className="ultra-muted">{r.seq}</td><td className="ultra-muted">{r.at?.slice(0, 19).replace('T', ' ')}</td><td>{r.actor}</td><td><span className="ultra-badge info">{r.action}</span></td><td className="ultra-muted">{r.target}</td><td className="ultra-muted">{r.detail}</td></tr>)}</tbody></table>
    </div>
    <p className="ultra-muted" style={{ marginTop: 10 }}>Append-only and hash-chained. Logs cannot be edited or deleted from this interface.</p>
  </>;
}

function Security() {
  const { data } = useApi('/ultra/security');
  if (!data) return <div className="ultra-skel" />;
  return <div className="ultra-grid ultra-cards">
    <Stat k="Audit Chain" v={data.chain.ok ? 'Intact' : 'BROKEN'} tone={data.chain.ok ? 'up' : 'down'} />
    <Stat k="DB Integrity" v={data.integrity} tone="up" />
    <Stat k="Failed Logins (24h)" v={data.failedLogins24h} />
    <Stat k="Active Sessions" v={data.sessions} />
    <Stat k="Emergency Stop" v={data.emergencyStop ? 'ACTIVE' : 'Off'} tone={data.emergencyStop ? 'down' : 'up'} />
    <Stat k="FREE ONLY" v={data.freeOnly ? 'On' : 'Off'} />
    <Stat k="Encryption Key" v={data.keySource === 'environment' ? 'Environment' : 'Local file'} />
    <div className="ultra-panel"><h3>Users by Role</h3>{data.users.map((u: any) => <div key={u.role} className="ultra-row" style={{ justifyContent: 'space-between' }}><span>{u.role}</span><span className="ultra-badge info">{u.n}</span></div>)}</div>
    <div className="ultra-panel"><h3>Recent Security Events</h3>{data.recentEvents.map((r: any) => <div key={r.seq} className="ultra-muted" style={{ marginBottom: 4 }}>{r.at?.slice(0, 10)} · {r.actor} · {r.action}</div>)}</div>
  </div>;
}

function System() {
  const { data } = useApi('/ultra/system');
  if (!data) return <div className="ultra-skel" />;
  return <div className="ultra-grid ultra-cards">
    <Stat k="Uptime" v={`${Math.floor(data.uptimeSec / 3600)}h ${Math.floor((data.uptimeSec % 3600) / 60)}m`} />
    <Stat k="Node" v={data.node} />
    <Stat k="Memory (RSS)" v={`${data.memoryMB} MB`} />
    <Stat k="Heap Used" v={`${data.heapMB} MB`} />
    <Stat k="Database" v={data.database} tone="up" />
    <Stat k="Records" v={data.records} />
    <Stat k="Users" v={data.users} />
    <Stat k="Audit Events" v={data.auditEvents} />
    <Stat k="Media Files" v={data.mediaFiles} />
    <Stat k="Storage" v={`${data.storageMB} MB`} />
    <div className="ultra-panel"><h3>Integrations</h3>{data.integrations.map((i: any) => <div key={i.id} className="ultra-row" style={{ justifyContent: 'space-between' }}><span>{i.name}</span><span className={`ultra-badge ${i.status === 'CONNECTED' ? 'ok' : 'warn'}`}>{i.status}</span></div>)}</div>
  </div>;
}

function Settings() {
  const { run } = useApp();
  const { data } = useApi('/ultra/settings');
  const [f, setF] = useState<any>(null);
  const cur = f || data;
  if (!cur) return <div className="ultra-skel" />;
  const set = (k: string, v: any) => setF({ ...cur, [k]: v });
  return <div className="ultra-panel" style={{ maxWidth: 640 }}>
    <h3>Platform Settings</h3>
    <div style={{ display: 'grid', gap: 12 }}>
      <label className="ultra-muted">Platform name<input className="ultra-input" style={{ width: '100%', marginTop: 4 }} value={cur.platformName || 'ARe TITAN X'} onChange={(e) => set('platformName', e.target.value)} /></label>
      <label className="ultra-muted">Daily paid-call limit<input className="ultra-input" type="number" style={{ width: '100%', marginTop: 4 }} value={cur.dailyPaidCalls ?? 0} onChange={(e) => set('dailyPaidCalls', Number(e.target.value))} /></label>
      <label className="ultra-row"><input type="checkbox" checked={!!cur.emergencyStop} onChange={(e) => set('emergencyStop', e.target.checked)} /> Emergency stop (blocks all exports)</label>
      <label className="ultra-row"><input type="checkbox" checked={!!cur.maintenanceMode} onChange={(e) => set('maintenanceMode', e.target.checked)} /> Maintenance mode flag</label>
      <button className="ultra-btn" onClick={async () => { if (await run(() => api('/ultra/settings', 'PUT', cur), 'Settings saved')) setF(null); }}>Save settings</button>
      <p className="ultra-muted">Settings are stored persistently and validated on the server. Every change is audit-logged.</p>
    </div>
  </div>;
}

function Reports() {
  const { data } = useApi('/ultra/reports');
  return <div className="ultra-panel" style={{ padding: 0, overflowX: 'auto' }}>
    <table className="ultra-table"><thead><tr><th>Project</th><th>Platform</th><th>Policy areas</th><th>Appeal</th><th>When</th></tr></thead>
      <tbody>{(data || []).map((r: any) => <tr key={r.id}><td><b>{r.project}</b><div className="ultra-muted">{r.id}</div></td><td>{r.platform}</td><td>{r.areas.map((a: string) => <span key={a} className="ultra-badge warn" style={{ marginRight: 4 }}>{a}</span>)}</td><td>{r.appeal ? <span className="ultra-badge info">drafted</span> : <span className="ultra-muted">—</span>}</td><td className="ultra-muted">{r.created?.slice(0, 10)}</td></tr>)}</tbody></table>
    {data?.length === 0 && <div className="ultra-muted" style={{ padding: 18 }}>No rejection reports recorded. Analyse notices in Rejection Analysis.</div>}
  </div>;
}

function Announcements() {
  const { run, confirm } = useApp();
  const { data } = useApi('/ultra/announcements');
  const [title, setTitle] = useState(''), [body, setBody] = useState('');
  return <>
    <div className="ultra-panel" style={{ maxWidth: 640, marginBottom: 14 }}>
      <h3>New announcement</h3>
      <div style={{ display: 'grid', gap: 10 }}>
        <input className="ultra-input" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
        <textarea className="ultra-input" placeholder="Message shown to every signed-in user" value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} rows={4} />
        <button className="ultra-btn" disabled={!title.trim() || !body.trim()} onClick={async () => { if (await run(() => api('/ultra/announcements', 'POST', { title, body }), 'Announcement published')) { setTitle(''); setBody(''); } }}>Publish</button>
      </div>
    </div>
    <div className="ultra-panel" style={{ padding: 0, overflowX: 'auto' }}>
      <table className="ultra-table"><thead><tr><th>Title</th><th>By</th><th>When</th><th></th></tr></thead>
        <tbody>{(data || []).map((a: any) => <tr key={a.id}><td><b>{a.title}</b><div className="ultra-muted">{a.body}</div></td><td className="ultra-muted">{a.by}</td><td className="ultra-muted">{a.created?.slice(0, 10)}</td><td><button className="ultra-btn danger sm" onClick={async () => { if (await confirm('Delete this announcement?')) await run(() => api(`/ultra/announcements/${a.id}`, 'DELETE'), 'Announcement deleted'); }}>Delete</button></td></tr>)}</tbody></table>
      {data?.length === 0 && <div className="ultra-muted" style={{ padding: 18 }}>No announcements yet.</div>}
    </div>
  </>;
}

function Stub({ path, title }: { path: string; title: string }) {
  const { data } = useApi(path);
  if (!data) return <div className="ultra-skel" />;
  return <div className="ultra-panel" style={{ maxWidth: 720 }}>
    <h3>{title} <span className="ultra-badge warn">{data.status}</span></h3>
    <p className="ultra-muted">{data.note}</p>
    <h4 style={{ margin: '14px 0 8px' }}>Required to activate:</h4>
    <ul className="ultra-muted" style={{ paddingLeft: 20, margin: 0 }}>{data.needs.map((n: string) => <li key={n} style={{ marginBottom: 4 }}>{n}</li>)}</ul>
  </div>;
}

export function UltraAdmin() {
  const [tab, setTab] = useState('dashboard');
  const [mini, setMini] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const cur = NAV.find(([k]) => k === tab);
  return <div className="ultra"><div className="ultra-layout">
    <aside className={`ultra-side ${mini ? 'mini' : ''} ${mobileOpen && !mini ? 'open' : ''}`}>
      <button className="ultra-hamburger" onClick={() => setMobileOpen(!mobileOpen)}>{mobileOpen ? <X size={17} /> : <Menu size={17} />}</button>
      <div className="ultra-brand"><div className="ultra-logo">U2</div><div><b>ULTRA 2.0</b><span>Super Admin</span></div></div>
      {SECTIONS.map(([sec, keys]) => <div key={sec}>
        <div className="ultra-sec">{sec}</div>
        {keys.map((k) => { const [key, label, Icon] = NAV.find(([x]) => x === k)!; return <button key={k} className={`ultra-nav ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}><Icon size={17} /><span>{label}</span></button>; })}
      </div>)}
      <button className="ultra-nav" onClick={() => setMini(!mini)}>{mini ? <Menu size={17} /> : <X size={17} />}<span>Collapse</span></button>
    </aside>
    {mobileOpen && !mini && <div className="ultra-overlay" onClick={() => setMobileOpen(false)} />}
    <main className="ultra-main">
      <div className="ultra-top"><div><h1>{cur?.[1]}</h1><div className="sub">Real TITAN X data · server-enforced permissions · every action audit-logged</div></div></div>
      {tab === 'dashboard' && <Dashboard />}
      {tab === 'users' && <Users />}
      {tab === 'content' && <Content />}
      {tab === 'moderation' && <Moderation />}
      {tab === 'reports' && <Reports />}
      {tab === 'announcements' && <Announcements />}
      {tab === 'audit' && <Audit />}
      {tab === 'security' && <Security />}
      {tab === 'system' && <System />}
      {tab === 'settings' && <Settings />}
      {tab === 'finance' && <Stub path="/ultra/finance" title="Finance & Monetization" />}
      {tab === 'livestream' && <Stub path="/ultra/livestream" title="Livestream Control" />}
      {tab === 'social' && <Stub path="/ultra/social" title="Social Graph" />}
    </main>
  </div></div>;
}
