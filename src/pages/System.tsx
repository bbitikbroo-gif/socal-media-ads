import { useState } from 'react';
import { OctagonX, Lock, Plus, Play, Settings, Download } from 'lucide-react';
import { api, useApi, useApp, saveBlob } from '../lib';
import { Card, PageHead, Field, Badge, Empty, Modal, ProjectSelect, when } from '../ui';

export function Agents() {
  const { run, can, confirm } = useApp();
  const { data } = useApi('/agents');
  const [edit, setEdit] = useState<any>(null), [projectId, setProject] = useState(''), [output, setOutput] = useState<any>(null), [busy, setBusy] = useState(''), [input, setInput] = useState('');
  const isAdmin = can('admin'), paid = (a: any) => a.engine === 'text' && a.provider && data?.freeOnly === false;
  const execute = async (a: any) => {
    if (paid(a) && !(await confirm(`${a.name} will call a paid AI API (${a.model}). Approve?`))) return;
    setBusy(a.id); const r = await run(() => api(`/agents/${a.key}/run`, 'POST', { projectId, prompt: input, approvePaid: !!paid(a) })); setBusy('');
    if (r) setOutput({ title: a.name, text: r.output });
  };
  const models = edit ? data.models[edit.engine] || [] : [];
  return <>
    <PageHead title="AI Agent System" sub="Every agent has a free local tool (rules and templates, not generative AI). Model generation is NOT CONNECTED under FREE ONLY."><ProjectSelect value={projectId} onChange={setProject} optional /></PageHead>
    <input className="mb-3" aria-label="Agent input" value={input} maxLength={2000} onChange={(e) => setInput(e.target.value)} placeholder="Optional input: concept keywords, or paste a rejection notice" />
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4 mb-3">{data?.agents.map((a: any) => <Card key={a.id} title={a.name}>
      <p className="muted mt-0 text-xs min-h-8">{a.purpose}</p>
      {data?.skills?.[a.key] && <details className="mb-2"><summary className="text-xs cursor-pointer" style={{ color: 'var(--c)' }}>Skills ({data.skills[a.key].length})</summary><ul className="muted text-xs mt-1 pl-4 space-y-0.5">{data.skills[a.key].map((s: string) => <li key={s}>{s}</li>)}</ul></details>}
      <div className="flex gap-1.5 flex-wrap mb-2">{!a.enabled ? <Badge>Disabled</Badge> : <Badge s="ok">Local tool</Badge>}{a.engine !== 'rules' && (paid(a) ? <Badge s="CONNECTED">{a.model}</Badge> : <Badge s="NOT CONNECTED">Generative: NOT CONNECTED</Badge>)}{busy === a.id && <Badge s="running">Running…</Badge>}</div>
      <div className="flex gap-1.5">
        {(can('ai') || can('review.decide')) && <button className="btn sm" aria-label={`Run ${a.name}`} disabled={!!busy || !a.enabled || (['security', 'integration'].includes(a.key) && !isAdmin)} onClick={() => execute(a)}><Play size={12} />Run</button>}
        <button className="btn sm" onClick={() => setEdit({ ...a })}><Settings size={12} />Configure</button>
      </div>
    </Card>)}</div>
    <Card title="Execution history">{data?.executions.length ? <div className="scroll-x"><table><thead><tr><th>Agent</th><th>Status</th><th>By</th><th>When</th><th /></tr></thead><tbody>{data.executions.map((x: any) => <tr key={x.id}><td>{x.agentName}</td><td><Badge s={x.status} /><div className="muted text-xs">{x.error}</div></td><td>{x.by}</td><td className="muted">{when(x.created)}</td><td>{x.output && <button className="btn sm" onClick={() => setOutput({ title: x.agentName, text: x.output })}>Output</button>}</td></tr>)}</tbody></table></div> : <Empty>No executions yet.</Empty>}</Card>
    {output && <Modal title={output.title} onClose={() => setOutput(null)}><pre className="whitespace-pre-wrap text-xs">{output.text}</pre><button className="btn sm" onClick={() => saveBlob(new Blob([output.text], { type: 'text/plain' }), 'agent-output.txt')}><Download size={12} />Download</button></Modal>}
    {edit && <Modal title={edit.name} onClose={() => setEdit(null)}>
      <div className="grid sm:grid-cols-2 gap-2">
        <label className="flex gap-2 sm:col-span-2"><input type="checkbox" checked={edit.enabled} onChange={(e) => setEdit({ ...edit, enabled: e.target.checked })} />Enabled</label>
        {edit.engine !== 'rules' && <Field label="Model (connected providers only)" className="sm:col-span-2"><select value={edit.model ? `${edit.provider}|${edit.model}` : ''} onChange={(e) => { const [provider, model] = e.target.value.split('|'); setEdit({ ...edit, provider: provider || '', model: model || '' }); }}><option value="">{models.length ? 'Not assigned' : 'NOT CONNECTED — add a provider in Integrations'}</option>{models.map((m: any) => <option key={m.provider + m.model} value={`${m.provider}|${m.model}`}>{m.provider} · {m.model}</option>)}</select></Field>}
        <Field label="Instructions" className="sm:col-span-2"><textarea value={edit.instructions} onChange={(e) => setEdit({ ...edit, instructions: e.target.value })} /></Field>
        <Field label="Input"><input value={edit.inputFormat} onChange={(e) => setEdit({ ...edit, inputFormat: e.target.value })} /></Field>
        <Field label="Output"><input value={edit.outputFormat} onChange={(e) => setEdit({ ...edit, outputFormat: e.target.value })} /></Field>
        <Field label="Permissions (declared scope)" className="sm:col-span-2"><input value={edit.permissions.join(', ')} onChange={(e) => setEdit({ ...edit, permissions: e.target.value.split(',').map((s) => s.trim()) })} /></Field>
        <Field label="Monthly call budget"><input type="number" value={edit.monthlyCallLimit} onChange={(e) => setEdit({ ...edit, monthlyCallLimit: +e.target.value })} /></Field>
        <Field label="Max output tokens"><input type="number" value={edit.maxTokens} onChange={(e) => setEdit({ ...edit, maxTokens: +e.target.value })} /></Field>
        <Field label="Retries on provider error (0–3)"><input type="number" value={edit.retries} onChange={(e) => setEdit({ ...edit, retries: +e.target.value })} /></Field>
      </div>
      {can('admin') ? <button className="btn primary mt-3" onClick={async () => { if (await run(() => api(`/agents/${edit.id}`, 'PUT', edit), 'Agent saved')) setEdit(null); }}>Save agent</button> : <p className="muted">Only administrators can change agents.</p>}
    </Modal>}
  </>;
}

export function Integrations() {
  const { run, can, confirm } = useApp();
  const { data } = useApi('/integrations');
  const [edit, setEdit] = useState<any>(null), [values, setValues] = useState<any>({}), [busy, setBusy] = useState('');
  const test = async (p: any) => {
    const external = ['webhook', 'mcp'].includes(p.id);
    if (external && !(await confirm(`Send a real test request to your ${p.name}?`))) return;
    setBusy(p.id); await run(() => api(`/integrations/${p.id}/test`, 'POST', { confirm: external }), 'Connection successful'); setBusy('');
  };
  return <>
    <PageHead title="AI Model & Integration Hub" sub="FREE ONLY: paid generation is refused even when a key is saved. To use media made elsewhere, import it in Asset Library. Keys are encrypted and never sent back to the browser." />
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 mb-3">{data?.providers.map((p: any) => <Card key={p.id} title={p.name} action={<Badge s={p.status} />}>
      {p.error && <p className="text-xs" style={{ color: '#fca5a5' }}>{p.error}</p>}
      <p className="muted text-xs mt-0">{p.source === 'environment' ? 'Key from environment variable. ' : ''}{p.testedAt ? `Tested ${when(p.testedAt)}. ` : ''}{p.status === 'CONNECTED' && p.models.length ? `${p.models.length} model(s)/item(s) available.` : ''}</p>
      {p.status === 'CONNECTED' && p.models.length > 0 && <details className="text-xs mb-2"><summary>Show list</summary><div className="max-h-32 overflow-auto muted">{p.models.join(', ')}</div></details>}
      <div className="flex gap-1.5 flex-wrap">
        {can('admin') && <button className="btn sm" onClick={() => { setEdit(p); setValues(Object.fromEntries(p.fields.map((f: any) => [f.key, f.value]))); }}>Configure</button>}
        {can('admin') && p.configured && p.status !== 'STORED – NO ADAPTER' && <button className="btn sm" disabled={busy === p.id} onClick={() => test(p)}>{busy === p.id ? 'Testing…' : 'Test connection'}</button>}
        {can('admin') && p.source === 'vault' && <button className="btn sm danger" onClick={async () => (await confirm(`Remove ${p.name} credentials?`)) && run(() => api(`/integrations/${p.id}`, 'DELETE'), 'Removed')}>Remove</button>}
      </div>
    </Card>)}</div>
    <Card title="Usage ledger">{data?.usage.length ? <div className="scroll-x"><table><thead><tr><th>When</th><th>Model</th><th>Kind</th><th>Status</th><th>Tokens</th></tr></thead><tbody>{data.usage.map((u: any) => <tr key={u.id}><td className="muted">{when(u.created)}</td><td>{u.model}</td><td>{u.kind}</td><td><Badge s={u.status} /></td><td>{u.tokens || '—'}</td></tr>)}</tbody></table></div> : <Empty>No paid calls recorded.</Empty>}</Card>
    {edit && <Modal title={`Configure ${edit.name}`} onClose={() => setEdit(null)}><form className="space-y-2" onSubmit={async (e) => { e.preventDefault(); if (await run(() => api(`/integrations/${edit.id}`, 'PUT', values), 'Saved (encrypted)')) setEdit(null); }}>
      {edit.fields.map((f: any) => <Field key={f.key} label={f.label + (f.secret && f.saved ? ' (saved — leave blank to keep)' : '')}><input type={f.secret ? 'password' : 'text'} autoComplete="off" value={values[f.key] || ''} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} /></Field>)}
      <button className="btn primary">Save</button>
    </form></Modal>}
  </>;
}

export function Templates() {
  const { run, can } = useApp();
  const { data } = useApi('/workflows');
  const { data: projects } = useApi<any[]>('/projects');
  const [projectId, setProject] = useState('');
  const { data: ev } = useApi(projectId ? `/projects/${projectId}/evaluate` : null);
  const project = projects?.find((p) => p.id === projectId);
  const unlocked = project?.category === 'gambling' && ev && !ev.findings.some((f: any) => ['prohibited', 'authorization', 'unverified'].includes(f.severity));
  return <>
    <PageHead title="Workflow Templates" sub="Editable starting points. Regulated templates unlock only for a gambling project whose eligibility and authorization are verified."><span className="muted text-xs">Unlock check:</span><ProjectSelect value={projectId} onChange={setProject} optional /></PageHead>
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{data?.templates.map((t: any) => { const locked = t.regulated && !unlocked; return <Card key={t.key} title={t.name} action={t.regulated && <Badge s={locked ? 'blocked' : 'ok'}>{locked ? 'Locked' : 'Unlocked'}</Badge>}>
      <p className="muted text-xs">{t.graph.nodes.map((n: any) => n.data.label).join(' → ')}</p>
      <button className="btn" disabled={locked || !can('workflow.write')} onClick={async () => { const w = await run(() => api('/workflows', 'POST', { name: t.name, graph: t.graph }), 'Workflow created'); if (w) location.hash = `#/whiteboard/${w.id}`; }}>{locked ? <Lock size={14} /> : <Plus size={14} />}Use template</button>
    </Card>; })}</div>
  </>;
}

export function Admin() {
  const { run, user, confirm } = useApp();
  const { data } = useApi('/admin');
  const { data: users } = useApi<any[]>('/users');
  const { data: projects } = useApi<any[]>('/projects');
  const [f, setF] = useState<any>({ role: 'creative' }), [limit, setLimit] = useState<string>('');
  if (!data) return <p className="muted">Loading…</p>;
  const roles = ['admin', 'creative', 'reviewer', 'viewer', ...(user.role === 'owner' ? ['owner'] : [])];
  const h = data.health;
  return <>
    <PageHead title="Super Admin" sub="Access control, limits, emergency stop, audit trail and system health.">
      <button className="btn" onClick={() => run(async () => saveBlob(new Blob([JSON.stringify(await api('/admin/export'), null, 2)], { type: 'application/json' }), 'titanx-export.json'), 'Data exported')}><Download size={15} />Export data</button>
      <button className="btn danger" onClick={async () => { const on = !data.settings.emergencyStop; if (await confirm(on ? 'Halt all workflow runs, AI calls and exports?' : 'Resume operations?')) run(() => api('/admin/settings', 'PUT', { emergencyStop: on }), on ? 'Emergency stop engaged' : 'Resumed'); }}><OctagonX size={15} />{data.settings.emergencyStop ? 'Release emergency stop' : 'Emergency stop'}</button>
    </PageHead>
    <div className="grid gap-3 lg:grid-cols-3 mb-3">
      <Card title="Users & roles" className="lg:col-span-2">
        <div className="scroll-x"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Access</th></tr></thead><tbody>{users?.map((u) => <tr key={u.id}><td>{u.name}</td><td>{u.email}</td><td><select aria-label={`Role for ${u.name}`} value={u.role} disabled={u.id === user.id} onChange={(e) => run(() => api(`/users/${u.id}`, 'PUT', { role: e.target.value }), 'Role updated')}>{[...new Set([...roles, u.role])].map((r) => <option key={r}>{r}</option>)}</select></td><td><button className="btn sm" disabled={u.id === user.id} onClick={() => run(() => api(`/users/${u.id}`, 'PUT', { active: !u.active }), 'Updated')}>{u.active ? 'Disable' : 'Enable'}</button></td></tr>)}</tbody></table></div>
        <form className="grid sm:grid-cols-5 gap-2 mt-3 items-end" onSubmit={async (e) => { e.preventDefault(); if (await run(() => api('/users', 'POST', f), 'User created')) setF({ role: 'creative' }); }}>
          <Field label="Name"><input required value={f.name || ''} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Email"><input type="email" required value={f.email || ''} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Temp password (10+)"><input type="password" required minLength={10} autoComplete="new-password" value={f.password || ''} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
          <Field label="Role"><select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{roles.map((r) => <option key={r}>{r}</option>)}</select></Field>
          <button className="btn primary"><Plus size={14} />Add user</button>
        </form>
      </Card>
      <Card title="Health & security">
        <p className="m-0">Database integrity: <Badge s={h.database === 'ok' ? 'ok' : 'fail'}>{h.database}</Badge></p>
        <p>Audit chain: <Badge s={data.chain.ok ? 'ok' : 'fail'}>{data.chain.ok ? 'intact' : `broken at #${data.chain.brokenAt}`}</Badge></p>
        <p className="muted text-xs">Uptime {Math.round(h.uptimeSec / 60)} min · {h.memoryMB} MB · Node {h.node}<br />Media files: {h.mediaFiles} · Active sessions: {h.sessions}<br />Failed logins (24h): {h.failedLogins24h}<br />Encryption key: {h.keySource}</p>
        <Field label={`Daily paid AI call limit (now ${data.settings.dailyPaidCalls})`}><div className="flex gap-2"><input type="number" min={0} value={limit} onChange={(e) => setLimit(e.target.value)} /><button className="btn" disabled={limit === ''} onClick={() => run(() => api('/admin/settings', 'PUT', { dailyPaidCalls: +limit }), 'Limit saved')}>Save</button></div></Field>
      </Card>
    </div>
    <Card title="Project access" className="mb-3">{projects?.length ? <div className="scroll-x"><table><thead><tr><th>Project</th>{users?.filter((u) => u.role === 'creative' || u.role === 'viewer').map((u) => <th key={u.id}>{u.name}</th>)}</tr></thead><tbody>{projects.map((p) => <tr key={p.id}><td>{p.name}</td>{users?.filter((u) => u.role === 'creative' || u.role === 'viewer').map((u) => <td key={u.id}><input type="checkbox" aria-label={`${u.name} can access ${p.name}`} checked={p.ownerId === u.id || (p.memberIds || []).includes(u.id)} disabled={p.ownerId === u.id} onChange={(e) => run(() => api(`/projects/${p.id}`, 'PUT', { memberIds: e.target.checked ? [...(p.memberIds || []), u.id] : p.memberIds.filter((x: string) => x !== u.id) }))} /></td>)}</tr>)}</tbody></table></div> : <Empty>No projects.</Empty>}<p className="muted text-xs mb-0">Admins and reviewers see all projects. Creative and viewer accounts see only those they own or are granted.</p></Card>
    <Card title="Audit log (latest 200)"><div className="scroll-x max-h-96 overflow-auto"><table><thead><tr><th>#</th><th>When</th><th>Actor</th><th>Action</th><th>Detail</th></tr></thead><tbody>{data.audit.map((a: any) => <tr key={a.seq}><td>{a.seq}</td><td className="muted whitespace-nowrap">{when(a.at)}</td><td>{a.actor}</td><td>{a.action}</td><td className="text-xs muted">{a.detail || a.target}</td></tr>)}</tbody></table></div></Card>
  </>;
}
