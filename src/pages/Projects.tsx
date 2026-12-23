import { useEffect, useState } from 'react';
import { Plus, Trash2, Save, Send, Download, Play } from 'lucide-react';
import { api, useApi, useApp, download } from '../lib';
import { Card, PageHead, Field, Badge, Empty, Findings, when } from '../ui';

export const PLATFORMS: [string, string][] = [['facebook', 'Facebook'], ['instagram', 'Instagram'], ['youtube', 'YouTube'], ['google_ads', 'Google Ads'], ['tiktok', 'TikTok'], ['other', 'Other authorized']];
const blank = { name: '', brief: '', category: 'general', country: '', region: '', platforms: [], targetMinAge: 18, operatorName: '', licenseId: '', landingUrl: '', promoTerms: '', copy: { headline: '', body: '', cta: '', disclosure: '' } };

export default function Projects({ args }: { args: string[] }) {
  return args[0] ? <Editor id={args[0]} key={args[0]} /> : <List />;
}

function List() {
  const { data } = useApi<any[]>('/projects');
  const { can } = useApp();
  const [q, setQ] = useState('');
  const rows = data?.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHead title="Projects" sub="Each project carries its brief, targeting, copy and compliance status."><input placeholder="Search projects" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 220 }} />{can('project.write') && <a className="btn primary" href="#/projects/new"><Plus size={15} />New project</a>}</PageHead>
      <Card>{rows?.length ? <div className="scroll-x"><table><thead><tr><th>Name</th><th>Category</th><th>Country</th><th>Status</th><th>Updated</th></tr></thead><tbody>{rows.map((p) => <tr key={p.id}><td><a href={`#/projects/${p.id}`} style={{ color: 'var(--c)' }}>{p.name}</a></td><td>{p.category.replace('_', ' ')}</td><td>{p.country || '—'}</td><td><Badge s={p.status} /></td><td className="muted">{when(p.updated)}</td></tr>)}</tbody></table></div> : <Empty>{data ? 'No projects. Create one to start the pipeline.' : 'Loading…'}</Empty>}</Card>
    </>
  );
}

function Editor({ id }: { id: string }) {
  const isNew = id === 'new';
  const { run, can, confirm, version } = useApp();
  const { data: all } = useApi<any[]>(isNew ? null : '/projects');
  const { data: comp } = useApi('/compliance');
  const { data: ev } = useApi(isNew ? null : `/projects/${id}/evaluate`);
  const { data: gate } = useApi(isNew ? null : `/projects/${id}/gate`);
  const { data: exportsList } = useApi<any[]>(isNew ? null : '/exports');
  const [f, setF] = useState<any>(isNew ? blank : null), [dirty, setDirty] = useState(false);
  useEffect(() => { const p = all?.find((x) => x.id === id); if (p && !dirty) setF({ ...blank, ...p, copy: { ...blank.copy, ...p.copy } }); }, [all, id, version]);
  if (!f) return <p className="muted">{all ? 'Project not found.' : 'Loading…'}</p>;
  const set = (k: string, v: any) => { setF({ ...f, [k]: v }); setDirty(true); };
  const input = (k: string, props: any = {}) => <input value={f[k] ?? ''} onChange={(e) => set(k, e.target.value)} {...props} />;
  const copy = (k: string) => ({ value: f.copy[k], onChange: (e: any) => set('copy', { ...f.copy, [k]: e.target.value }) });
  const save = async () => {
    const out = await run(() => api(isNew ? '/projects' : `/projects/${id}`, isNew ? 'POST' : 'PUT', { ...f, targetMinAge: Number(f.targetMinAge) }), 'Project saved');
    if (out) { setDirty(false); if (isNew) location.hash = `#/projects/${out.id}`; }
  };
  return (
    <>
      <PageHead title={isNew ? 'New project' : f.name || 'Project'} sub={dirty ? 'Unsaved changes — screening reflects the last saved version.' : 'Changes to a submitted or approved version require a new approval.'}>
        <a className="btn" href="#/projects">All projects</a>
        {!isNew && <a className="btn" href="#/whiteboard"><Play size={15} />Run workflow</a>}
        {!isNew && can('project.write') && <button className="btn danger" onClick={async () => { if (await confirm(`Delete "${f.name}" and its creatives, translations and reviews?`)) { if (await run(() => api(`/projects/${id}`, 'DELETE'), 'Deleted')) location.hash = '#/projects'; } }}><Trash2 size={15} />Delete</button>}
        {can('project.write') && <button className="btn primary" onClick={save}><Save size={15} />Save</button>}
      </PageHead>
      <div className="grid gap-3 xl:grid-cols-[1.4fr_1fr] items-start">
        <div className="space-y-3 min-w-0">
          <Card title="Brief & classification">
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Project name">{input('name')}</Field>
              <Field label="Category"><select value={f.category} onChange={(e) => set('category', e.target.value)}><option value="general">General product / service</option><option value="responsible_gaming">Responsible gaming awareness</option><option value="gambling">Gambling (regulated)</option></select></Field>
              <Field label="Brief" className="sm:col-span-2"><textarea value={f.brief} onChange={(e) => set('brief', e.target.value)} placeholder="Product, audience, goal, tone" /></Field>
              <Field label="Target country (2-letter code)">{input('country', { maxLength: 2, placeholder: 'e.g. GB' })}</Field>
              <Field label="Region (optional)">{input('region')}</Field>
              <Field label="Minimum audience age">{input('targetMinAge', { type: 'number', min: 13 })}</Field>
              <Field label="Destination URL">{input('landingUrl', { placeholder: 'https://' })}</Field>
              <Field label="Operator / brand legal name">{input('operatorName')}</Field>
              <Field label="Operator licence (from Compliance Center)"><select value={f.licenseId} onChange={(e) => set('licenseId', e.target.value)}><option value="">None</option>{comp?.licenses.map((l: any) => <option key={l.id} value={l.id}>{l.operator} · {l.jurisdiction} · {l.number} ({l.status})</option>)}</select></Field>
              <fieldset className="sm:col-span-2 border-0 p-0 m-0"><legend className="muted text-xs mb-1">Platforms</legend><div className="flex gap-3 flex-wrap">{PLATFORMS.map(([k, l]) => <label key={k} className="flex gap-1.5 items-center"><input type="checkbox" checked={f.platforms.includes(k)} onChange={(e) => set('platforms', e.target.checked ? [...f.platforms, k] : f.platforms.filter((x: string) => x !== k))} />{l}</label>)}</div></fieldset>
            </div>
          </Card>
          <Card title="Ad copy">
            <div className="space-y-3">
              <Field label="Headline"><input {...copy('headline')} /></Field>
              <Field label="Body"><textarea {...copy('body')} /></Field>
              <Field label="Call to action"><input {...copy('cta')} /></Field>
              <Field label="Disclosure (age notice, responsible use, terms)"><textarea {...copy('disclosure')} /></Field>
              <Field label="Promotional terms"><textarea value={f.promoTerms} onChange={(e) => set('promoTerms', e.target.value)} /></Field>
            </div>
          </Card>
        </div>
        <div className="space-y-3 min-w-0">
          <Card title="Compliance screening">{isNew ? <Empty>Save to screen this project.</Empty> : <Findings ev={ev} />}</Card>
          {!isNew && <Card title="Approval & export">
            {gate && <p className="mt-0">{gate.allowed ? <Badge s="ok">Export unlocked</Badge> : <Badge s="blocked">Export locked</Badge>}</p>}
            {gate?.reasons.map((r: string) => <p key={r} className="muted text-xs my-1">• {r}</p>)}
            <div className="flex gap-2 flex-wrap mt-3">
              <button className="btn" disabled={dirty || !ev?.eligible || !can('project.write')} onClick={() => run(() => api(`/projects/${id}/submit`, 'POST', {}), 'Submitted for human review')}><Send size={14} />Submit for review</button>
              <button className="btn primary" disabled={dirty || !gate?.allowed || !can('export')} onClick={() => run(async () => { const e = await api(`/projects/${id}/export-copy`, 'POST', {}); await download(e.id, e.filename); }, 'Copy pack exported')}><Download size={14} />Export copy pack</button>
            </div>
            {exportsList?.filter((e) => e.projectId === id).slice(0, 5).map((e) => <button key={e.id} className="btn sm mt-2 mr-2" onClick={() => run(() => download(e.id, e.filename))}><Download size={12} />{e.filename}</button>)}
          </Card>}
        </div>
      </div>
    </>
  );
}
