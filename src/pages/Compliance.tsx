import { useState } from 'react';
import { RefreshCw, Plus, Trash2, ScanSearch, FileWarning } from 'lucide-react';
import { api, useApi, useApp, saveBlob } from '../lib';
import { Card, PageHead, Field, Badge, Empty, Modal, Findings, ProjectSelect, when } from '../ui';
import { PLATFORMS } from './Projects';

const Link = ({ href }: { href: string }) => href ? <a href={href} target="_blank" rel="noreferrer" style={{ color: 'var(--c)' }}>source ↗</a> : <span className="muted">no source</span>;

function Policies({ items }: { items: any[] }) {
  const { run, can } = useApp();
  const [open, setOpen] = useState<any>(null), [version, setVersion] = useState(''), [url, setUrl] = useState(''), [busy, setBusy] = useState('');
  const p = open && items.find((x) => x.id === open);
  return <>
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{[...items].reverse().map((x) => <Card key={x.id} title={PLATFORMS.find(([k]) => k === x.platform)?.[1]} action={<Badge s={x.status} />}>
      <p className="mt-0">{x.title} · <Link href={x.url} /></p>
      <p className="muted text-xs">Version: {x.version || '—'}<br />Verified: {when(x.verifiedAt)} {x.verifiedBy}<br />Fetched: {when(x.fetchedAt)}</p>
      <div className="flex gap-2"><button className="btn sm" disabled={!x.url || busy === x.id || !can('audit.run')} onClick={async () => { setBusy(x.id); await run(() => api(`/policies/${x.id}/fetch`, 'POST', {}), 'Official page retrieved'); setBusy(''); }}><RefreshCw size={12} />{busy === x.id ? 'Fetching…' : 'Retrieve'}</button><button className="btn sm" onClick={() => { setOpen(x.id); setVersion(x.version || new Date().toISOString().slice(0, 10)); setUrl(x.url); }}>Review</button></div>
    </Card>)}</div>
    {p && <Modal title={p.title} onClose={() => setOpen(null)}>
      <p><Link href={p.url} /> · {p.fetchNote || 'Not fetched yet.'}</p>
      <pre className="whitespace-pre-wrap text-xs max-h-64 overflow-auto glass p-3">{p.snapshot || 'No snapshot.'}</pre>
      {can('compliance.write') ? <div className="space-y-2">
        <Field label="Official source URL"><input value={url} onChange={(e) => setUrl(e.target.value)} /></Field>
        {url !== p.url && <button className="btn" onClick={() => run(() => api(`/policies/${p.id}`, 'PUT', { url }), 'Source updated; re-verification needed')}>Save URL</button>}
        <Field label="Policy version / effective date you reviewed"><input value={version} onChange={(e) => setVersion(e.target.value)} /></Field>
        <div className="flex gap-2"><button className="btn primary" onClick={async () => { if (await run(() => api(`/policies/${p.id}`, 'PUT', { status: 'verified', version }), 'Marked verified for 90 days')) setOpen(null); }}>I read the full source — mark verified</button><button className="btn" onClick={() => run(() => api(`/policies/${p.id}`, 'PUT', { status: 'unverified' }), 'Marked unverified')}>Unverify</button></div>
      </div> : <p className="muted">Only compliance reviewers can verify.</p>}
    </Modal>}
  </>;
}

const FORMS: Record<string, [string, string, string?][]> = {
  jurisdictions: [['code', 'Country code (2 letters)'], ['name', 'Country name'], ['status', 'Legal position'], ['minAge', 'Minimum age', 'number'], ['sourceUrl', 'Official source URL (https)'], ['basis', 'Legal basis summary'], ['blockedRegions', 'Restricted regions (comma separated)']],
  licenses: [['operator', 'Operator legal name'], ['jurisdiction', 'Country code'], ['regulator', 'Regulator'], ['number', 'Licence number'], ['registryUrl', 'Public register URL (https)'], ['expires', 'Expiry date', 'date'], ['notes', 'Notes']],
  authorizations: [['operator', 'Operator legal name'], ['jurisdiction', 'Country code'], ['platform', 'Platform'], ['reference', 'Certification / permission reference'], ['evidenceUrl', 'Evidence URL (https)'], ['expires', 'Expiry date', 'date'], ['notes', 'Notes']],
};

function Register({ kind, items }: { kind: string; items: any[] }) {
  const { run, can, confirm } = useApp();
  const [form, setForm] = useState<any>(null), [verify, setVerify] = useState<any>(null), [note, setNote] = useState('');
  const init = () => setForm({ status: 'unverified', platform: 'facebook', minAge: 18 });
  const allowed = kind === 'jurisdictions' ? can('compliance.write') : can('compliance.write') || can('project.write');
  return <Card title={{ jurisdictions: 'Jurisdictions', licenses: 'Operator licences', authorizations: 'Platform authorizations' }[kind]} action={allowed && <button className="btn sm primary" onClick={init}><Plus size={13} />Add</button>}>
    {items.length ? <div className="scroll-x"><table><thead><tr><th>Record</th><th>Details</th><th>Status</th><th /></tr></thead><tbody>{items.map((r) => <tr key={r.id}>
      <td>{kind === 'jurisdictions' ? `${r.name} (${r.code})` : <>{r.operator}<div className="muted text-xs">{r.jurisdiction}{r.platform ? ' · ' + r.platform : ''}</div></>}</td>
      <td className="text-xs">{kind === 'jurisdictions' ? <>{r.basis}<br /><Link href={r.sourceUrl} /> · checked {r.verifiedAt ? when(r.verifiedAt) : 'never'} · {r.minAge || 18}+</> : <>{r.number || r.reference} · <Link href={r.registryUrl || r.evidenceUrl} /><br />Expires {r.expires || '—'}{r.verifiedBy && <><br />{r.verifiedBy}: {r.verificationNote}</>}</>}</td>
      <td><Badge s={r.status === 'licensed' ? 'ok' : r.status}>{r.status === 'licensed' ? 'Lawful with licence' : r.status}</Badge>{r.locked && <div className="muted text-xs">Locked safeguard</div>}</td>
      <td className="whitespace-nowrap">{!r.locked && can('compliance.write') && <>{kind !== 'jurisdictions' && <button className="btn sm mr-1" onClick={() => { setVerify(r); setNote(''); }}>Verify</button>}<button className="btn sm icon danger" aria-label="Delete record" onClick={async () => (await confirm('Delete this record?')) && run(() => api(`/compliance/${kind}/${r.id}`, 'DELETE'), 'Deleted')}><Trash2 size={12} /></button></>}</td>
    </tr>)}</tbody></table></div> : <Empty>No records. Nothing is assumed: unrecorded means not authorized.</Empty>}
    {form && <Modal title="Add record" onClose={() => setForm(null)}><form className="grid sm:grid-cols-2 gap-2" onSubmit={async (e) => { e.preventDefault(); if (await run(() => api(`/compliance/${kind}`, 'POST', form), 'Recorded')) setForm(null); }}>
      {FORMS[kind].map(([k, label, type]) => <Field key={k} label={label}>
        {k === 'status' ? <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="unverified">Unverified</option><option value="licensed">Lawful with a licence (verified by me)</option><option value="prohibited">Prohibited</option></select>
          : k === 'platform' ? <select value={form.platform} onChange={(e) => setForm({ ...form, platform: e.target.value })}>{PLATFORMS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            : <input type={type || 'text'} value={form[k] ?? ''} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />}
      </Field>)}
      <button className="btn primary sm:col-span-2">Save record</button>
    </form></Modal>}
    {verify && <Modal title={`Verify ${verify.operator}`} onClose={() => setVerify(null)}>
      <p>Open the <Link href={verify.registryUrl || verify.evidenceUrl} /> and confirm the reference <b>{verify.number || verify.reference}</b> is current and belongs to this operator. TITAN X cannot verify this automatically.</p>
      <Field label="What did you check?"><textarea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <div className="flex gap-2 mt-3">{['verified', 'rejected'].map((status) => <button key={status} className={`btn ${status === 'verified' ? 'primary' : 'danger'}`} onClick={async () => { if (await run(() => api(`/compliance/${kind}/${verify.id}/verify`, 'POST', { status, note }), 'Recorded')) setVerify(null); }}>{status === 'verified' ? 'Verified' : 'Reject'}</button>)}</div>
    </Modal>}
  </Card>;
}

function Preflight() {
  const [projectId, setProject] = useState('');
  const { data } = useApi(projectId ? `/projects/${projectId}/preflight` : null);
  return <>
    <Card className="mb-3"><div className="flex gap-2 items-center flex-wrap"><ProjectSelect value={projectId} onChange={setProject} /><span className="muted text-xs">White-hat pre-flight: checks your ad against the most common cross-platform rejection reasons before you submit. It reduces risk; it never guarantees approval.</span></div></Card>
    {data && <div className="grid gap-3 md:grid-cols-2">
      <Card title="Per-platform readiness">{data.platforms.map((x: any) => <div key={x.platform} className="mb-2"><Badge s={x.ready ? 'ok' : 'prohibited'}>{x.ready ? 'READY' : 'BLOCKED'}</Badge> <b>{x.platform}</b>{!x.ready && <div className="muted text-xs mt-1">{x.blockers.map((b: string) => <div key={b}>• {b}</div>)}</div>}</div>)}</Card>
      <Card title="White-hat checklist">{data.checklist.map(([n, ok]: any) => <div key={n} className="text-sm mb-1">{ok ? '✓' : '✗'} {n}</div>)}<p className="muted text-xs mt-2">{data.disclaimer}</p></Card>
    </div>}
  </>;
}

export function Compliance() {
  const { data } = useApi('/compliance');
  const [tab, setTab] = useState('policies');
  return <>
    <PageHead title="Platform Compliance Center" sub="Platform policy profiles, legal position by country, licences and authorizations. Records are human-verified and expire." />
    <div className="flex gap-2 flex-wrap mb-3">{[['policies', 'Policy profiles'], ['preflight', 'White-hat pre-flight'], ['jurisdictions', 'Jurisdictions'], ['licenses', 'Licences'], ['authorizations', 'Platform authorization']].map(([k, l]) => <button key={k} className={`btn ${tab === k ? 'primary' : ''}`} onClick={() => setTab(k)}>{l}</button>)}</div>
    {!data ? <p className="muted">Loading…</p> : tab === 'policies' ? <Policies items={data.policies} /> : tab === 'preflight' ? <Preflight /> : <Register key={tab} kind={tab} items={data[tab]} />}
  </>;
}

export function Auditor() {
  const { run, can } = useApp();
  const { data: audits } = useApi<any[]>('/audits');
  const [url, setUrl] = useState(''), [projectId, setProject] = useState(''), [busy, setBusy] = useState(false), [sel, setSel] = useState('');
  const a = audits?.find((x) => x.id === sel) || audits?.[0];
  return <>
    <PageHead title="AI Landing Page Auditor" sub="Rules-based inspection of the live destination, including a visitor-versus-reviewer cloaking comparison." />
    <Card className="mb-3"><form className="flex gap-2 flex-wrap" onSubmit={async (e) => { e.preventDefault(); setBusy(true); const r = await run(() => api('/audits', 'POST', { url, projectId }), 'Audit complete'); if (r) setSel(r.id); setBusy(false); }}>
      <input type="url" required placeholder="https://destination.example" value={url} onChange={(e) => setUrl(e.target.value)} style={{ flex: 1, minWidth: 220, width: 'auto' }} />
      <ProjectSelect value={projectId} onChange={setProject} optional />
      <button className="btn primary" disabled={busy || !can('audit.run')}><ScanSearch size={15} />{busy ? 'Inspecting…' : 'Run audit'}</button>
    </form><p className="muted text-xs mb-0">Use the project’s exact destination URL so the result counts towards its compliance check.</p></Card>
    <div className="grid gap-3 lg:grid-cols-[280px_1fr] items-start">
      <Card title="Reports">{audits?.length ? audits.map((x) => <button key={x.id} className={`btn sm w-full !justify-start mb-1 overflow-hidden ${a?.id === x.id ? 'primary' : ''}`} onClick={() => setSel(x.id)}>{x.failed} fail · {new URL(x.url).hostname}</button>) : <span className="muted">None yet.</span>}</Card>
      <Card title={a ? a.url : 'Report'} action={a && <button className="btn sm" onClick={() => saveBlob(new Blob([JSON.stringify(a, null, 2)], { type: 'application/json' }), 'landing-audit.json')}>Download report</button>}>
        {a ? <><p className="muted mt-0">{a.passed} passed · {a.failed} failed · {when(a.created)} · {a.by}</p><div className="scroll-x"><table><thead><tr><th>Check</th><th>Result</th><th>Evidence</th><th>Correction</th></tr></thead><tbody>{a.checks.map((c: any) => <tr key={c.key}><td>{c.label}</td><td><Badge s={c.result} /></td><td className="text-xs muted">{c.evidence}</td><td className="text-xs">{c.result === 'pass' ? '—' : c.fix}</td></tr>)}</tbody></table></div><p className="muted text-xs">{a.limitations}</p></> : <Empty>Run an audit to see evidence and recommendations.</Empty>}
      </Card>
    </div>
  </>;
}

export function Rejections() {
  const { run, can } = useApp();
  const { data } = useApi<any[]>('/rejections');
  const [f, setF] = useState<any>({ platform: 'facebook', notice: '', projectId: '' }), [sel, setSel] = useState(''), [evidence, setEvidence] = useState(''), [confirmed, setConfirmed] = useState(false);
  const r = data?.find((x) => x.id === sel) || data?.[0];
  return <>
    <PageHead title="AI Rejection Analysis" sub="Paste the platform’s actual notice. You get transparent corrections and, where justified, an honest appeal. No moderation workarounds." />
    <Card title="Import notice" className="mb-3">
      <div className="flex gap-2 flex-wrap mb-2"><select value={f.platform} onChange={(e) => setF({ ...f, platform: e.target.value })} style={{ width: 'auto' }} aria-label="Platform">{PLATFORMS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select><ProjectSelect value={f.projectId} onChange={(projectId) => setF({ ...f, projectId })} optional /></div>
      <textarea value={f.notice} onChange={(e) => setF({ ...f, notice: e.target.value })} placeholder="Paste the rejection notice exactly as received" aria-label="Rejection notice" />
      <button className="btn primary mt-2" disabled={!can('project.write') || f.notice.length < 20} onClick={async () => { const out = await run(() => api('/rejections', 'POST', f), 'Analyzed'); if (out) { setSel(out.id); setF({ ...f, notice: '' }); } }}><FileWarning size={14} />Analyze</button>
    </Card>
    {r && <div className="grid gap-3 lg:grid-cols-2 items-start">
      <Card title="Analysis" action={<select aria-label="Past notices" value={r.id} onChange={(e) => setSel(e.target.value)} style={{ width: 'auto' }}>{data!.map((x) => <option key={x.id} value={x.id}>{x.platform} · {when(x.created)}</option>)}</select>}>
        <blockquote className="muted m-0 mb-3 whitespace-pre-wrap">{r.notice}</blockquote>
        {r.matches.length ? r.matches.map((m: any) => <div key={m.area} className="mb-2"><b>{m.area}</b><div>{m.recommendation}</div></div>) : <p>No policy area recognised. Read the official policy and ask the platform to identify the violation.</p>}
        <p>Official policy: {r.policy.title} {r.policy.url && <a href={r.policy.url} target="_blank" rel="noreferrer" style={{ color: 'var(--c)' }}>open ↗</a>} <Badge s={r.policy.status} /></p>
        {r.policy.excerpt ? <pre className="whitespace-pre-wrap text-xs max-h-40 overflow-auto">{r.policy.excerpt}</pre> : <p className="muted text-xs">No snapshot retrieved. Use Compliance Center → Retrieve.</p>}
        {r.currentStatus && <Findings ev={{ status: r.currentStatus, findings: r.findings, disclaimer: 'Screening at time of import.' }} />}
      </Card>
      <Card title="Appeal preparation">
        <Field label="Concrete evidence the decision was mistaken"><textarea value={evidence} onChange={(e) => setEvidence(e.target.value)} /></Field>
        <label className="flex gap-2 my-2"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />I confirm the ad complies and these facts are true.</label>
        <button className="btn" disabled={!confirmed || evidence.length < 30} onClick={() => run(() => api(`/rejections/${r.id}/appeal`, 'POST', { evidence, confirm: confirmed }), 'Draft prepared')}>Prepare appeal draft</button>
        {r.appeal && <><textarea readOnly value={r.appeal} className="mt-3" style={{ minHeight: 240 }} aria-label="Appeal draft" /><button className="btn sm mt-1" onClick={() => saveBlob(new Blob([r.appeal]), 'appeal.txt')}>Download</button><p className="muted text-xs">Submit it yourself through the platform’s official review channel.</p></>}
      </Card>
    </div>}
  </>;
}
