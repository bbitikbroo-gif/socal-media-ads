import { useEffect, useState } from 'react';
import { Terminal, Upload, ExternalLink } from 'lucide-react';
import { api, useApi, useApp } from './lib';
import { Card, Badge, Field } from './ui';
import { supports } from './engine';
import { uploadAsset } from './pages/Library';

// Lets the floating assistant hand a slash command to this bar.
let queued = '';
export const queueCommand = (text: string) => { queued = text; location.hash = '#/video'; window.dispatchEvent(new Event('titanx:cmd')); };

const EXAMPLES = ['/cinematic ARe Technology 15s vertical', '/logo ARe Technology 6s', '৬ সেকেন্ডের ARe টেকনোলজি লোগো অ্যানিমেশন বানাও', '/reels "Big idea" "Small steps" 15s', '/storyboard 30s', '/free-status'];

export default function CommandBar({ projectId, creativeId, onResult }: { projectId: string; creativeId?: string; onResult: (r: any) => Promise<void> | void }) {
  const { can } = useApp();
  const { data: assets } = useApi<any[]>('/assets');
  const [text, setText] = useState(''), [ids, setIds] = useState<string[]>([]), [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<{ bad?: boolean; text: string; status?: any } | null>(null);
  const [open, setOpen] = useState(true);
  const [nonce, setNonce] = useState(0), [enc, setEnc] = useState({ webm: false, mp4: false });
  useEffect(() => { Promise.all([supports('webm'), supports('mp4')]).then(([webm, mp4]) => setEnc({ webm, mp4 })); }, []);
  const send = async (value = text) => {
    if (!value.trim() || busy) return;
    setBusy(true); setReply(null);
    try {
      const r = await api('/commands', 'POST', { text: value, projectId: projectId || undefined, creativeId, assetIds: ids });
      setReply({ text: r.message, status: r.status });
      if (r.creativeId) { setText(''); setIds([]); await onResult(r); }
    } catch (e: any) { setReply({ bad: true, text: e.message }); }
    setBusy(false);
  };
  useEffect(() => { const f = () => setNonce((n) => n + 1); addEventListener('titanx:cmd', f); return () => removeEventListener('titanx:cmd', f); }, []);
  useEffect(() => { if (queued) { const v = queued; queued = ''; setOpen(true); setText(v); send(v); } }, [nonce]);
  const visual = assets?.filter((a) => /^(image|video)\//.test(a.mime)) || [];
  if (!open) return <button className="btn primary console-pill" onClick={() => setOpen(true)}><Terminal size={15} />Open command console</button>;
  return (
    <div className="glass console" role="region" aria-label="Command console">
      <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
        <b className="flex items-center gap-2 text-[13px]"><Terminal size={15} />Command to video</b>
        <span className="flex gap-1.5 items-center"><Badge s="ok">FREE ONLY · local engine</Badge><span className="max-sm:hidden"><Badge s="info">Motion graphics, not generative AI</Badge></span><button type="button" className="btn sm" onClick={() => setOpen(false)}>Hide console</button></span>
      </div>
      <div className="console-extra">
      <div className="flex gap-1.5 flex-wrap mt-2">{EXAMPLES.map((x) => <button key={x} type="button" className="btn sm" onClick={() => setText(x)}>{x}</button>)}</div>
      {!!visual.length && <details className="mt-2 text-xs"><summary>Use uploaded assets ({ids.length} selected)</summary><div className="flex gap-3 flex-wrap max-h-28 overflow-auto mt-1">{visual.map((a) => <label key={a.id} className="flex gap-1.5"><input type="checkbox" checked={ids.includes(a.id)} onChange={(e) => setIds(e.target.checked ? [...ids, a.id] : ids.filter((x) => x !== a.id))} />{a.name}</label>)}</div></details>}
      {reply && <div role="status" className={`badge ${reply.bad ? 'bad' : 'ok'} !whitespace-pre-wrap !rounded-lg !block mt-2 !font-medium`}>{reply.text}</div>}
      {reply?.status && <div className="text-xs mt-2 grid gap-1" data-testid="free-status">
        <div>Local engine: <b>${reply.status.localEngine.cost}</b>, no external calls, not generative AI.</div>
        <div>Native AI video: <b>{reply.status.nativeVideo.status}</b>. {reply.status.nativeVideo.reason}</div>
        <div>Paid provider calls: <b>{reply.status.paidProviderCalls}</b> · recorded today: {reply.status.paidCallsRecordedToday}</div>
        <div>This browser: WebM {enc.webm ? 'supported' : 'NOT supported'} · MP4 {enc.mp4 ? 'supported' : 'not supported'}</div>
      </div>}
      {!can('creative.write') && <p className="muted text-xs mb-0">Your role can check status but cannot create videos.</p>}
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input aria-label="Video command" value={text} onChange={(e) => setText(e.target.value)} placeholder='e.g. /logo ARe Technology 6s — or “৬ সেকেন্ডের লোগো ভিডিও বানাও”' maxLength={600} />
        <button className="btn primary" disabled={busy || !text.trim()}>{busy ? 'Working…' : 'Run command'}</button>
      </form>
    </div>
  );
}

export function NativeVideoPanel({ projectId, onImported }: { projectId?: string; onImported: (asset: any, seconds: number) => void }) {
  const { run, can, confirm, toast } = useApp();
  const [file, setFile] = useState<File | null>(null);
  const importFile = async () => {
    if (!file) return;
    if (!(await confirm(`Confirm you made or are licensed to use "${file.name}" in advertising. This is recorded with your name. TITAN X cannot screen what is inside footage.`))) return;
    const seconds = await new Promise<number>((res) => { const v = document.createElement('video'); v.preload = 'metadata'; v.onloadedmetadata = () => res(Number.isFinite(v.duration) ? v.duration : 6); v.onerror = () => res(0); v.src = URL.createObjectURL(file); });
    if (!seconds) return toast('That file is not a playable MP4 or WebM video', true);
    const a = await run(() => uploadAsset(file, { projectId: projectId || '', origin: 'manual-import', license: 'Imported by user; uploader attests advertising rights' }), 'Video imported');
    if (a) { setFile(null); onImported(a, Math.min(120, Math.max(1, +seconds.toFixed(1)))); }
  };
  return (
    <Card title="AI text-to-video / image-to-video" action={<Badge s="NOT CONNECTED" />}>
      <p className="muted text-xs mt-0">No official zero-cost video-generation interface is available to this app. Nothing is automated or charged. You can make a clip yourself on Arena, then import the file here.</p>
      <a className="btn sm" href="https://arena.ai/video" target="_blank" rel="noopener noreferrer"><ExternalLink size={12} />Open arena.ai/video (manual)</a>
      <p className="muted text-xs">Check that site’s own price and usage terms before using it.</p>
      {can('asset.write') && <div className="space-y-2">
        <Field label="Import local video (MP4 or WebM, max 60 MB)"><input type="file" accept="video/mp4,video/webm" onChange={(e) => setFile(e.target.files?.[0] || null)} /></Field>
        <button className="btn sm" disabled={!file} onClick={importFile}><Upload size={12} />Import video file</button>
        <p className="muted text-xs mb-0">The clip’s own audio is not carried into renders.</p>
      </div>}
    </Card>
  );
}
