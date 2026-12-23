import { useState } from 'react';
import { Upload, Trash2, Search, Check, Ban, Download } from 'lucide-react';
import { api, useApi, useApp, media, download } from '../lib';
import { Card, PageHead, Field, Badge, Empty, Modal, Findings, ProjectSelect, when } from '../ui';

export async function uploadAsset(file: File | Blob, meta: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(meta)) if (v) fd.append(k, v);
  fd.append('file', file, meta.name || (file as File).name || 'asset');
  return api('/assets', 'POST', fd);
}

export function Assets() {
  const { run, can, confirm } = useApp();
  const { data } = useApi<any[]>('/assets');
  const [type, setType] = useState(''), [projectId, setProject] = useState(''), [license, setLicense] = useState(''), [tags, setTags] = useState('');
  const [q, setQ] = useState(''), [kind, setKind] = useState('images'), [stock, setStock] = useState<any[] | null>(null), [busy, setBusy] = useState(false);
  const rows = data?.filter((a) => a.mime.startsWith(type));
  return (
    <>
      <PageHead title="Asset Library" sub="Brand assets, music and footage. Originals are stored unchanged; edits always create new files." />
      {can('asset.write') && <div className="grid lg:grid-cols-2 gap-3 mb-3">
        <Card title="Upload">
          <div className="grid sm:grid-cols-2 gap-2">
            <Field label="Licence / ownership (required for music)"><input value={license} onChange={(e) => setLicense(e.target.value)} placeholder="Owned by us / licence ref…" /></Field>
            <Field label="Tags (e.g. brand, logo, music)"><input value={tags} onChange={(e) => setTags(e.target.value)} /></Field>
            <Field label="Attach to project"><ProjectSelect value={projectId} onChange={setProject} optional /></Field>
            <label className="btn primary self-end"><Upload size={15} />Choose files<input type="file" multiple hidden accept="image/png,image/jpeg,image/webp,audio/*,video/mp4,video/webm" onChange={async (e) => { const files = [...(e.target.files || [])]; e.target.value = ''; for (const file of files) await run(() => uploadAsset(file, { license, tags, projectId }), `Uploaded ${file.name}`); }} /></label>
          </div>
        </Card>
        <Card title="Openly licensed stock (Openverse)">
          <form className="flex gap-2 flex-wrap" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setStock(await run(() => api(`/stock?kind=${kind}&q=${encodeURIComponent(q)}`))); setBusy(false); }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} required placeholder="Search commercial-use media" style={{ flex: 1, minWidth: 160, width: 'auto' }} />
            <select value={kind} onChange={(e) => { setKind(e.target.value); setStock(null); }} style={{ width: 'auto' }} aria-label="Stock type"><option value="images">Images</option><option value="audio">Music / audio</option></select>
            <button className="btn" disabled={busy}><Search size={14} />{busy ? 'Searching…' : 'Search'}</button>
          </form>
          <p className="muted text-xs">Licence data comes from Openverse. Check the source page before commercial use.</p>
          <div className="grid gap-1.5 max-h-44 overflow-auto">{stock?.length === 0 && <span className="muted">No results.</span>}{stock?.map((s) => <div key={s.id} className="flex justify-between gap-2 items-center"><span className="text-xs min-w-0 truncate"><a href={s.landing} target="_blank" rel="noreferrer" style={{ color: 'var(--c)' }}>{s.title || 'Untitled'}</a> · {s.license} · {s.creator}</span><button className="btn sm" onClick={() => run(() => api('/stock/import', 'POST', { id: s.id, kind }), 'Imported with licence record')}>Import</button></div>)}</div>
        </Card>
      </div>}
      <div className="flex gap-2 mb-3 flex-wrap">{[['', 'All'], ['image', 'Images'], ['audio', 'Audio'], ['video', 'Video']].map(([k, l]) => <button key={l} className={`btn sm ${type === k ? 'primary' : ''}`} onClick={() => setType(k)}>{l}</button>)}</div>
      {rows?.length ? <div className="grid gap-3 grid-cols-2 md:grid-cols-3 xl:grid-cols-5">{rows.map((a) => <div key={a.id} className="glass p-2.5 min-w-0">
        <div className="h-32 grid place-items-center overflow-hidden rounded-lg bg-black/30">
          {a.mime.startsWith('image') ? <img src={media(a)} alt={a.name} className="max-h-32 max-w-full" /> : a.mime.startsWith('audio') ? <audio controls src={media(a)} className="w-full" /> : <video controls src={media(a)} className="max-h-32 max-w-full" />}
        </div>
        <div className="truncate mt-2" title={a.name}>{a.name}</div>
        <div className="muted text-[11px] truncate" title={a.license}>{(a.size / 1024).toFixed(0)} KB · {a.license || 'No licence recorded'}</div>
        <div className="flex gap-1.5 mt-1.5"><a className="btn sm" href={media(a)} target="_blank" rel="noreferrer">Original</a>{can('asset.write') && <button className="btn sm danger icon" aria-label={`Delete ${a.name}`} onClick={async () => (await confirm(`Delete ${a.name}?`)) && run(() => api(`/assets/${a.id}`, 'DELETE'), 'Deleted')}><Trash2 size={12} /></button>}</div>
      </div>)}</div> : <Card><Empty>No assets yet.</Empty></Card>}
    </>
  );
}

export function Reviews() {
  const { run, can } = useApp();
  const { data: reviews } = useApi<any[]>('/reviews');
  const { data: projects } = useApi<any[]>('/projects');
  const { data: creatives } = useApi<any[]>('/creatives');
  const { data: exportsList } = useApi<any[]>('/exports');
  const [open, setOpen] = useState<any>(null), [notes, setNotes] = useState('');
  const project = (id: string) => projects?.find((p) => p.id === id);
  const decide = async (decision: string) => { if (await run(() => api(`/reviews/${open.id}/decide`, 'POST', { decision, notes }), `Marked ${decision}`)) { setOpen(null); setNotes(''); } };
  const p = open && project(open.projectId), c = open && creatives?.find((x) => x.id === open.creativeId);
  return (
    <>
      <PageHead title="Approvals & Exports" sub="Human decisions are bound to the exact content version. Regulated material cannot be approved by its submitter." />
      <Card title="Review queue" className="mb-3">{reviews?.length ? <div className="scroll-x"><table><thead><tr><th>Project</th><th>Status</th><th>Submitted by</th><th>When</th><th /></tr></thead><tbody>{reviews.map((r) => <tr key={r.id}><td>{project(r.projectId)?.name || 'Deleted'}</td><td><Badge s={r.status} />{r.notes && <div className="muted text-xs">{r.notes}</div>}</td><td>{r.requestedByName}</td><td className="muted">{when(r.created)}</td><td><button className="btn sm" onClick={() => setOpen(r)}>Open</button></td></tr>)}</tbody></table></div> : <Empty>Nothing submitted yet.</Empty>}</Card>
      <Card title="Export history">{exportsList?.length ? <div className="scroll-x"><table><thead><tr><th>File</th><th>Project</th><th>SHA-256</th><th>By</th><th /></tr></thead><tbody>{exportsList.map((e) => <tr key={e.id}><td>{e.filename}<div className="muted text-xs">{when(e.created)}</div></td><td>{project(e.projectId)?.name || '—'}</td><td className="muted text-xs">{e.sha256.slice(0, 16)}…</td><td>{e.by}</td><td><button className="btn sm" onClick={() => run(() => download(e.id, e.filename))}><Download size={12} />Download</button></td></tr>)}</tbody></table></div> : <Empty>No exports yet.</Empty>}</Card>
      {open && <Modal title={`Review: ${p?.name}`} onClose={() => setOpen(null)}>
        <div className="space-y-3">
          <div className="glass p-3"><b>{p?.copy?.headline || '(no headline)'}</b><p className="my-1 whitespace-pre-wrap">{p?.copy?.body}</p><p className="my-1">{p?.copy?.cta}</p><p className="muted text-xs whitespace-pre-wrap">{p?.copy?.disclosure}</p><p className="muted text-xs">Target: {p?.country || '—'} · {p?.targetMinAge}+ · {p?.platforms?.join(', ')} · {p?.landingUrl}</p></div>
          {c && <div className="glass p-3"><b>{c.kind === 'image' ? 'Design' : 'Video'}: {c.name}</b><ul className="text-xs">{[...(c.doc.layers || []).map((l: any) => l.text), ...(c.doc.scenes || []).map((s: any) => `${s.title} — ${s.caption}`), ...(c.doc.subtitles || []).map((s: any) => s.text)].filter(Boolean).map((t: string, i: number) => <li key={i}>{t}</li>)}</ul><a className="btn sm" href={`#/${c.kind}/${c.id}`}>Open in studio to inspect visuals</a></div>}
          <Findings ev={open.evaluation} />
          {open.status === 'pending' && can('review.decide') && <>
            <Field label="Reviewer notes (required to reject)"><textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
            <div className="flex gap-2 justify-end"><button className="btn danger" onClick={() => decide('rejected')}><Ban size={14} />Reject</button><button className="btn primary" onClick={() => decide('approved')}><Check size={14} />Approve this version</button></div>
          </>}
        </div>
      </Modal>}
    </>
  );
}
