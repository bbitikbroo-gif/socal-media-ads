import { useEffect, useRef, useState, Fragment } from 'react';
import { Plus, Play, Pause, Save, Trash2, ArrowLeft, ArrowRight, Film, Upload, Wand2, Captions, Send, Mic } from 'lucide-react';
import { api, useApi, useApp, media, download, saveBlob, store } from '../lib';
import { Card, PageHead, Field, Badge, Empty, ProjectSelect } from '../ui';
import { uploadAsset } from './Library';
import { useImages } from './ImageStudio';
import { frame, loadFonts, renderVideo, supports, outSize, mixAudio, bands, Format, SIZES, FX, STYLES, total } from '../engine';
import CommandBar, { NativeVideoPanel } from '../CommandBar';
import Pipeline, { Host } from '../Pipeline';

const DURATIONS = [6, 10, 15, 30, 60, 120];
const rid = () => Math.random().toString(36).slice(2, 9);
const scene = (p: any = {}) => ({ id: rid(), title: 'Scene', caption: '', voiceover: '', assetId: '', duration: 3, transition: 'fade', motion: 'zoom-in', color: '#16224d', ...p });
const fit = (scenes: any[], secs: number) => { const t = scenes.reduce((s, x) => s + x.duration, 0) || 1; let used = 0; return scenes.map((s, i) => { const d = i === scenes.length - 1 ? +(secs - used).toFixed(2) : +((s.duration / t) * secs).toFixed(2); used += d; return { ...s, duration: d }; }); };
const stamp = (t: number) => { const ms = Math.round(t * 1000); const p = (n: number, l = 2) => String(n).padStart(l, '0'); return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`; };
const unstamp = (s: string) => { const [h, m, sec] = s.replace(',', '.').split(':').map(Number); return h * 3600 + m * 60 + sec; };

export default function VideoStudio({ args }: { args: string[] }) {
  const { run, can, confirm, toast } = useApp();
  const { data: creatives } = useApi<any[]>('/creatives?kind=video');
  const { data: assets } = useApi<any[]>('/assets');
  const { data: agents } = useApi('/agents');
  const { data: projects } = useApi<any[]>('/projects');
  const [projectId, setProject] = useState(''), [cur, setCur] = useState<any>(null), [doc, setDoc] = useState<any>(null), [dirty, setDirty] = useState(false);
  const [sel, setSel] = useState(0), [t, setT] = useState(0), [playing, setPlaying] = useState(false), [ttsModel, setTts] = useState('');
  const [queue, setQueue] = useState<{ id: string; label: string; status: string; progress: number }[]>([]);
  const [format, setFormat] = useState<Format>('webm'), [result, setResult] = useState<any>(null), [pending, setPending] = useState<any>(null), [fontsReady, setFonts] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const [mp4, setMp4] = useState(false);
  const [view, setView] = useState<'preview' | 'pipeline'>(args[0] === 'pipeline' ? 'pipeline' : 'preview'), [tab, setTab] = useState<'templates' | 'agents'>('templates');
  const { data: templates } = useApi<any[]>('/video-templates');
  const [pick, setPick] = useState('cinematic'), [brand, setBrand] = useState(''), [secs, setSecs] = useState(''), [shape, setShape] = useState(''), [making, setMaking] = useState(false);
  const levels = useRef<number[][] | null>(null), [levelTick, setLevelTick] = useState(0);
  useEffect(() => { if (doc) supports('mp4', outSize(doc), doc.audio.length > 0).then((yes) => { setMp4(yes); if (!yes) setFormat('webm'); }); }, [doc?.aspect, doc?.res, doc?.audio.length]);
  // Visualizer scenes need the audio's frequency bands for the preview, exactly as the renderer computes them.
  const audioKey = doc?.scenes.some((x: any) => x.style === 'visualizer') && assets ? JSON.stringify(doc.audio.map((a: any) => [a.assetId, a.start, a.volume])) : '';
  useEffect(() => { levels.current = null; if (!audioKey || !doc.audio.length) return setLevelTick((n) => n + 1); let off = false; mixAudio(doc, (id) => assets!.find((a) => a.id === id), total(doc)).then((b) => { if (!off) { levels.current = bands(b); setLevelTick((n) => n + 1); } }).catch((e) => toast(e.message, true)); return () => { off = true; }; }, [audioKey, doc ? total(doc) : 0]);
  const canvas = useRef<HTMLCanvasElement>(null), audios = useRef<Record<string, HTMLAudioElement>>({}), videos = useRef<Record<string, HTMLVideoElement>>({});
  const images = useImages(assets);
  const { data: gate } = useApi(cur ? `/projects/${cur.projectId}/gate?creativeId=${cur.id}` : null);
  const draft = !!gate?.evaluation.regulated && (!gate.allowed || dirty);
  for (const a of assets || []) if (a.mime.startsWith('video') && !videos.current[a.id]) { const v = document.createElement('video'); v.src = media(a); v.muted = true; v.playsInline = true; v.preload = 'auto'; videos.current[a.id] = v; }
  const load = (c: any) => { setCur(c); setDoc(structuredClone(c.doc)); setProject(c.projectId); setDirty(false); setSel(0); setT(0); setPlaying(false); setResult(null); store.setItem('titanx.video', c.id); };
  // Reopen the last video after a reload; everything is stored on the server.
  useEffect(() => { if (creatives && !cur) { const c = creatives.find((x) => x.id === (args[0] && args[0] !== 'pipeline' ? args[0] : store.getItem('titanx.video'))); if (c) load(c); } }, [creatives, args[0]]);
  const len = doc ? total(doc) : 0;

  useEffect(() => { if (doc) loadFonts(doc).then(() => setFonts(true)); }, [doc]);
  useEffect(() => () => abort.current?.abort(), []); // leaving the page cancels a running render
  useEffect(() => { const el = canvas.current; if (!el || !doc) return; const [W, H] = SIZES[doc.aspect]; if (el.width !== W) el.width = W; if (el.height !== H) el.height = H; frame(el.getContext('2d')!, doc, t, images, videos.current, draft, levels.current); });
  const stopMedia = () => { Object.values(audios.current).forEach((a) => a.pause()); Object.values(videos.current).forEach((v) => v.pause()); };
  const syncMedia = (time: number) => {
    for (const tr of doc.audio) { const el = audios.current[tr.id]; if (!el) continue; el.volume = tr.volume; const at = time - tr.start; if (at >= 0 && at < (el.duration || 0)) { if (el.paused) { el.currentTime = at; el.play().catch(() => {}); } } else el.pause(); }
    let s = 0; for (const sc of doc.scenes) { const v = videos.current[sc.assetId]; if (v) { if (time >= s && time < s + sc.duration) { if (v.paused) { v.currentTime = time - s; v.play().catch(() => {}); } } else v.pause(); } s += sc.duration; }
  };
  const audioFor = (tr: any) => (audios.current[tr.id] ||= new Audio(media(assets?.find((a) => a.id === tr.assetId))));
  useEffect(() => {
    if (!playing || !doc) return;
    doc.audio.forEach(audioFor);
    const t0 = performance.now() - (t >= len ? 0 : t) * 1000; let raf = 0;
    const tick = () => { const time = (performance.now() - t0) / 1000; if (time >= len) { setT(len); setPlaying(false); return; } setT(time); syncMedia(time); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); stopMedia(); };
  }, [playing]);

  const change = (d: any) => { setDoc(d); setDirty(true); };
  const s = doc?.scenes[sel];
  const patch = (p: any) => change({ ...doc, scenes: doc.scenes.map((x: any, i: number) => (i === sel ? { ...x, ...p } : x)) });
  const create = async () => {
    const c = await run(() => api('/creatives', 'POST', { projectId, kind: 'video', name: `Video ${(creatives?.length || 0) + 1}`, doc: { aspect: '16:9', intro: '', outro: '', subtitles: [], audio: [], scenes: fit([scene({ title: 'Opening' }), scene({ title: 'Product' }), scene({ title: 'Closing' })], 15) } }), 'Video created');
    if (c) load(c);
  };
  const save = async () => { const c = await run(() => api(`/creatives/${cur.id}`, 'PUT', { doc, name: cur.name }), 'Saved'); if (c) { setCur(c); setDirty(false); } return c; };
  const storyboard = async () => {
    if (!(await confirm('Replace the scenes with a storyboard built from this project’s copy? (Template, no AI.)'))) return;
    const p = projects!.find((x) => x.id === cur.projectId), c = p.copy || {};
    const parts = [['Hook', c.headline || p.name], ['Context', p.brief], ['Offer', c.body], ['Action', c.cta], ['Disclosure', c.disclosure]].filter(([, v]) => v);
    change({ ...doc, scenes: fit(parts.map(([title, v]) => scene({ title, caption: String(v).slice(0, 140), voiceover: String(v), duration: title === 'Disclosure' ? 2 : 3 })), len || 15) }); setSel(0);
  };
  const captions = () => { let a = 0; change({ ...doc, subtitles: doc.scenes.map((x: any) => { const sub = { start: a, end: a + x.duration, text: x.voiceover || x.caption }; a += x.duration; return sub; }).filter((x: any) => x.text) }); };
  const srt = (vtt: boolean) => saveBlob(new Blob([(vtt ? 'WEBVTT\n\n' : '') + doc.subtitles.map((x: any, i: number) => `${i + 1}\n${vtt ? stamp(x.start).replace(',', '.') : stamp(x.start)} --> ${vtt ? stamp(x.end).replace(',', '.') : stamp(x.end)}\n${x.text}\n`).join('\n')], { type: 'text/plain' }), `${cur.name}.${vtt ? 'vtt' : 'srt'}`);
  const importSrt = async (file: File) => { const out = (await file.text()).replace(/\r/g, '').split('\n\n').map((b) => { const lines = b.split('\n'); const i = lines.findIndex((l) => l.includes('-->')); if (i < 0) return null; const [a, z] = lines[i].split('-->').map((x) => unstamp(x.trim())); return { start: a, end: z, text: lines.slice(i + 1).join(' ') }; }).filter(Boolean); if (!out.length) return toast('No subtitle cues found', true); change({ ...doc, subtitles: out }); };
  const addAudio = (assetId: string) => change({ ...doc, audio: [...doc.audio, { id: rid(), assetId, start: 0, volume: 0.8 }] });
  const tts = async () => {
    if (!(await confirm('This calls a paid voice API. Approve this spend?'))) return;
    const a = await run(() => api('/ai/voice', 'POST', { projectId: cur.projectId, model: ttsModel, text: s.voiceover, approvePaid: true }), 'Voiceover generated');
    if (a) { let start = 0; for (let i = 0; i < sel; i++) start += doc.scenes[i].duration; change({ ...doc, audio: [...doc.audio, { id: rid(), assetId: a.id, start, volume: 1 }] }); }
  };

  const encode = async (saved: any, fmt: Format, signal: AbortSignal, progress: (n: number) => void) => {
    const g = await api(`/projects/${saved.projectId}/gate?creativeId=${saved.id}`);
    if (!g.allowed) throw new Error('Render for export blocked. ' + g.reasons.join(' '));
    const out = await renderVideo(saved.doc, await api('/assets'), fmt, signal, progress);
    signal.throwIfAborted();
    return out;
  };
  const keep = async (saved: any, out: any) => {
    const filename = `${saved.name}-${saved.doc.aspect.replace(':', 'x')}.${out.ext}`;
    const fd = new FormData(); fd.append('projectId', saved.projectId); fd.append('creativeId', saved.id); fd.append('file', out.blob, filename);
    const e = await api('/exports', 'POST', fd);
    setResult((old: any) => { if (old) URL.revokeObjectURL(old.url); return { id: e.id, filename: e.filename, url: URL.createObjectURL(out.blob), size: out.blob.size, mime: out.mime, ext: out.ext, seconds: out.seconds, creativeId: saved.id, updated: saved.updated }; });
    return e;
  };
  const host: Host = {
    projectId,
    show: (c) => load(c),
    flush: async () => !dirty || !!(await save()),
    render: encode,
    store: keep,
    download: (e) => download(e.id, e.filename),
  };
  const createFromTemplate = async () => {
    setMaking(true);
    await run(async () => {
      const r = await api('/commands', 'POST', { text: `/${pick} ${brand.includes('"') ? brand : brand.replace(/\s+/g, ' ')}`, projectId: projectId || undefined, overrides: { duration: secs ? Number(secs) : undefined, aspect: shape || undefined } });
      await onCommand(r); setView('preview');
    }, 'Template created');
    setMaking(false);
  };
  const startResize = (e: React.PointerEvent, i: number) => {
    e.stopPropagation(); e.preventDefault();
    const track = (e.currentTarget as HTMLElement).closest('.track') as HTMLElement, x0 = e.clientX, base = doc, d0 = doc.scenes[i].duration, perPx = len / track.clientWidth;
    const move = (ev: PointerEvent) => change({ ...base, scenes: base.scenes.map((x: any, n: number) => (n === i ? { ...x, duration: Math.max(1, Math.round((d0 + (ev.clientX - x0) * perPx) * 2) / 2) } : x)) });
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };
  // Gate first, render locally, then the server re-checks the gate before the file is stored.
  const render = async (andDownload = true) => {
    if (abort.current) return toast('A render is already running', true);
    if (result && result.creativeId === cur.id && !dirty && result.updated === cur.updated && result.ext === format) {
      if (andDownload) await run(() => download(result.id, result.filename), 'Downloaded the rendered file');
      else toast('This version is already rendered. Preview it below.');
      return;
    }
    const ac = new AbortController(); abort.current = ac;
    const job = { id: rid(), label: `${cur.name} · ${doc.aspect} · ${len.toFixed(0)}s · ${format.toUpperCase()}`, status: 'running', progress: 0 };
    const set = (p: any) => setQueue((q) => q.map((x) => (x.id === job.id ? { ...x, ...p } : x)));
    try {
      const saved = dirty ? await save() : cur;
      if (!saved) return;
      setPlaying(false); setResult(null);
      setQueue((q) => [job, ...q]);
      const out = await encode(saved, format, ac.signal, (progress) => set({ progress }));
      const e = await keep(saved, out);
      set({ status: 'succeeded' });
      if (andDownload) await download(e.id, e.filename);
      toast(andDownload ? 'Video rendered and exported' : 'Video rendered. Preview it below, then download.');
    } catch (e: any) {
      const cancelled = e.name === 'AbortError';
      set({ status: cancelled ? 'cancelled' : 'failed', error: cancelled ? '' : e.message }); toast(cancelled ? 'Render cancelled. Nothing was saved.' : e.message, !cancelled);
    } finally { abort.current = null; setT(0); }
  };
  // Commands: open the creative the server returned, then render once it is in the editor.
  const onCommand = async (r: any) => {
    const list = await api('/creatives?kind=video');
    const c = list.find((x: any) => x.id === r.creativeId);
    if (!c) return toast('The video could not be opened', true);
    if (c.id !== cur?.id) load(c);
    else if (dirty && !(await save())) return;
    if (r.action === 'render' || r.action === 'export') setPending({ id: c.id, download: r.action === 'export' });
  };
  useEffect(() => { if (pending && cur?.id === pending.id && doc) { setPending(null); render(pending.download); } }, [pending, cur, doc]);

  const pct = (x: number) => `${(x / (len || 1)) * 100}%`;
  let acc = 0, textAt = 0;
  const voiceModels = agents?.models.voice || [];
  const running = queue.find((q: any) => q.status === 'running');
  const seek = (time: number) => { setPlaying(false); setT(Math.max(0, Math.min(len, time))); };
  const chosen = templates?.find((x) => x.id === pick);
  const media_agents = (agents?.agents || []).filter((a: any) => ['video', 'voice', 'image'].includes(a.engine) || /script|storyboard|video|motion|caption|subtitle/i.test(a.name));
  return (
    <div className="studio">
      <PageHead title="AI Video & Motion Studio" sub="Templates, commands and a production pipeline. Local motion graphics encoded in your browser; not generative AI.">
        <ProjectSelect value={projectId} onChange={(v) => { setProject(v); setCur(null); setDoc(null); }} />
        <select aria-label="Open video" style={{ width: 'auto' }} value={cur?.id || ''} onChange={(e) => { const c = creatives!.find((x) => x.id === e.target.value); if (c) load(c); }}><option value="">Open video…</option>{creatives?.filter((c) => !projectId || c.projectId === projectId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        {can('creative.write') && <button className="btn primary" disabled={!projectId} onClick={create}><Plus size={15} />New video</button>}
      </PageHead>
      <div className="studio-grid">
        <aside className="studio-left space-y-3" aria-label="Agent and template selector">
          <Card>
            <div className="flex gap-1.5 mb-2"><button className={`btn sm ${tab === 'templates' ? 'primary' : ''}`} onClick={() => setTab('templates')}>Templates</button><button className={`btn sm ${tab === 'agents' ? 'primary' : ''}`} onClick={() => setTab('agents')}>Agents</button></div>
            {tab === 'templates' ? <>
              <div className="template-list">{templates?.map((x) => <button key={x.id} className={`template ${x.id === pick ? 'on' : ''}`} aria-pressed={x.id === pick} onClick={() => setPick(x.id)} style={{ ['--t' as any]: x.accent }}><b>{x.name}</b><span>{x.aspect} · {x.duration}s</span></button>)}</div>
              {chosen && <div className="space-y-2 mt-2">
                <p className="muted text-xs m-0">{chosen.description}</p>
                <Field label="Name or headline"><input dir="auto" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder={pick === 'gaming' ? 'Not needed' : 'e.g. ARe Technology'} /></Field>
                <div className="grid grid-cols-2 gap-2"><Field label="Length"><select value={secs} onChange={(e) => setSecs(e.target.value)}><option value="">{chosen.duration}s</option>{[5, 6, 10, 15, 20, 30, 45, 60].map((d) => <option key={d} value={d}>{d}s</option>)}</select></Field><Field label="Format"><select value={shape} onChange={(e) => setShape(e.target.value)}><option value="">{chosen.aspect}</option><option value="16:9">16:9</option><option value="9:16">9:16</option><option value="1:1">1:1</option></select></Field></div>
                <button className="btn primary w-full" disabled={making || !can('creative.write') || (pick !== 'gaming' && !brand.trim())} onClick={createFromTemplate}><Wand2 size={14} />Create from template</button>
              </div>}
            </> : <div className="space-y-2 text-xs">
              <div className="template on"><b>Local production agent</b><span>Rules and templates · free · in use</span></div>
              <p className="muted m-0">Other agents are not used by local rendering. Those that need a model stay NOT CONNECTED until one is configured.</p>
              {media_agents.map((a: any) => <div key={a.id} className="flex justify-between gap-2 items-center"><span>{a.name}</span><Badge s={a.engine === 'rules' ? 'ok' : a.provider ? 'UNTESTED' : 'NOT CONNECTED'}>{a.engine === 'rules' ? 'rules' : a.provider ? 'configured' : 'NOT CONNECTED'}</Badge></div>)}
              <a href="#/agents" style={{ color: 'var(--c)' }}>All agents</a>
            </div>}
          </Card>
          {!doc && <NativeVideoPanel projectId={projectId} onImported={() => {}} />}
        </aside>
        <div className="studio-center space-y-3 min-w-0">
          <div className="flex gap-1.5"><button className={`btn sm ${view === 'preview' ? 'primary' : ''}`} onClick={() => setView('preview')}>Preview</button><button className={`btn sm ${view === 'pipeline' ? 'primary' : ''}`} onClick={() => setView('pipeline')}>Production pipeline</button></div>
          <Pipeline host={host} visible={view === 'pipeline'} templates={templates || []} />
          {!doc ? view === 'preview' && <Card><Empty>{projectId ? 'Open or create a video, pick a template, or type a command below.' : 'Pick a template, or type a command below.'}</Empty></Card> : <>
            <div hidden={view !== 'preview'}><Card>
              <div className="flex gap-2 flex-wrap mb-3">
                <input aria-label="Video name" value={cur.name} onChange={(e) => { setCur({ ...cur, name: e.target.value }); setDirty(true); }} style={{ width: 160 }} />
                <select aria-label="Aspect ratio" value={doc.aspect} onChange={(e) => change({ ...doc, aspect: e.target.value })} style={{ width: 'auto' }}><option value="16:9">Landscape 16:9</option><option value="9:16">Portrait 9:16</option><option value="1:1">Square 1:1</option></select>
                <select aria-label="Target length" value="" onChange={(e) => change({ ...doc, scenes: fit(doc.scenes, +e.target.value) })} style={{ width: 'auto' }}><option value="">Length: {len.toFixed(1)}s</option>{DURATIONS.map((d) => <option key={d} value={d}>Fit to {d}s</option>)}</select>
                <button className="btn sm" onClick={storyboard}><Wand2 size={13} />Storyboard from copy</button>
              </div>
              <div className="stage relative"><canvas ref={canvas} aria-label="Video preview" />
                {running && <div className="render-overlay"><div className="text-sm font-semibold">Rendering {running.progress}%</div><div className="h-2 w-56 max-w-full rounded bg-white/15"><div className="h-full rounded" style={{ width: running.progress + '%', background: 'var(--c)' }} /></div><button className="btn sm danger" onClick={() => abort.current?.abort()}>Cancel render</button></div>}
              </div>
              <div className="flex items-center gap-2 mt-3"><button className="btn icon" aria-label={playing ? 'Pause' : 'Play'} onClick={() => setPlaying(!playing)}>{playing ? <Pause size={15} /> : <Play size={15} />}</button><input type="range" aria-label="Playhead" min={0} max={len} step={0.05} value={t} onChange={(e) => seek(+e.target.value)} /><span className="muted text-xs whitespace-nowrap">{t.toFixed(1)} / {len.toFixed(1)}s</span></div>
              <div className="flex gap-2 flex-wrap mt-3 items-center">
                {gate && <Badge s={gate.allowed && !dirty ? 'ok' : 'warn'}>{gate.allowed ? (dirty ? 'Unsaved changes' : 'Export unlocked') : 'Export locked'}</Badge>}<div className="flex-1" />
                <button className="btn" onClick={save} disabled={!can('creative.write')}><Save size={14} />Save</button>
                <button className="btn" disabled={!can('project.write')} onClick={async () => { if (dirty && !(await save())) return; await run(() => api(`/projects/${cur.projectId}/submit`, 'POST', { creativeId: cur.id }), 'Submitted for review'); }}><Send size={14} />Submit</button>
                <select aria-label="Export format" value={format} onChange={(e) => setFormat(e.target.value as Format)} style={{ width: 'auto' }}><option value="webm">WebM</option>{mp4 && <option value="mp4">MP4</option>}</select>
                <button className="btn primary" onClick={() => render(true)} disabled={!can('export') || queue.some((q) => q.status === 'running')}><Film size={14} />Render & export</button>
              </div>
              {gate && !gate.allowed && <p className="muted text-xs mb-0">{gate.reasons.join(' ')}</p>}
            </Card></div>
            <Card title="Render queue" >{queue.length ? queue.map((q: any) => <div key={q.id} className="py-1.5"><div className="flex justify-between gap-2"><span>{q.label}</span><Badge s={q.status}>{q.status} {q.progress}%</Badge></div><div className="h-1.5 rounded bg-white/10 mt-1" role="progressbar" aria-valuenow={q.progress} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded" style={{ width: q.progress + '%', background: 'var(--c)' }} /></div>{q.error && <div className="text-xs mt-1" style={{ color: '#fca5a5' }}>{q.error}</div>}</div>) : <span className="muted">No renders this session. Frames are encoded one by one on your device; speed depends on your hardware. Stay on this page until it finishes.</span>}</Card>
            {result && result.creativeId === cur.id && <Card title="Rendered file" action={<button className="btn sm primary" onClick={() => run(() => download(result.id, result.filename))}>Download {result.ext.toUpperCase()}</button>}>
              <video data-testid="render-result" src={result.url} controls playsInline className="w-full max-h-[50vh] rounded-lg bg-black" />
              <p className="muted text-xs mb-0">{result.filename} · {(result.size / 1024).toFixed(0)} KB · {result.seconds.toFixed(1)}s · {result.mime}{dirty || result.updated !== cur.updated ? ' · from an earlier version' : ''}</p>
            </Card>}
          </>}
        </div>
        <aside className="studio-right space-y-3 min-w-0" aria-label="Inspector">
          {doc && <>
            <Card title="Output"><div className="grid grid-cols-2 gap-2">
              <Field label="Resolution"><select value={doc.res || ''} onChange={(e) => change({ ...doc, res: +e.target.value || undefined })}>{!doc.res && <option value="">Original</option>}<option value="720">720p</option><option value="1080">1080p</option></select></Field>
              <Field label="Frame rate"><select value={doc.fps || 30} onChange={(e) => change({ ...doc, fps: +e.target.value })}><option value="30">30 fps</option><option value="24">24 fps</option></select></Field>
            </div><p className="muted text-xs mb-0">{outSize(doc).join(' × ')} pixels. 1080p takes longer; support depends on your device.</p>
              {cur.concept && <details className="text-xs mt-2"><summary>Concept and script</summary><p className="muted">{cur.concept.summary} {cur.concept.source}</p>{cur.concept.script.map((x: any, i: number) => <p key={i} className="m-0 mb-1" dir="auto"><b>{x.at}s {x.title}:</b> {x.narration || x.onScreen}</p>)}</details>}
            </Card>
            {s && <Card title={`Scene ${sel + 1}`} action={<div className="flex gap-1">
              {([[-1, ArrowLeft], [1, ArrowRight]] as const).map(([d, Icon]) => <button key={d} className="btn sm icon" aria-label={d < 0 ? 'Move scene earlier' : 'Move scene later'} onClick={() => { const j = sel + d; if (j < 0 || j >= doc.scenes.length) return; const a = [...doc.scenes]; [a[sel], a[j]] = [a[j], a[sel]]; change({ ...doc, scenes: a }); setSel(j); }}><Icon size={12} /></button>)}
              <button className="btn sm icon" aria-label="Add scene" onClick={() => { change({ ...doc, scenes: [...doc.scenes, scene()] }); setSel(doc.scenes.length); }}><Plus size={12} /></button>
              <button className="btn sm icon danger" aria-label="Delete scene" disabled={doc.scenes.length < 2} onClick={() => { change({ ...doc, scenes: doc.scenes.filter((_: any, i: number) => i !== sel) }); setSel(Math.max(0, sel - 1)); }}><Trash2 size={12} /></button></div>}>
              <div className="space-y-2">
                <Field label="Title"><input value={s.title} onChange={(e) => patch({ title: e.target.value })} /></Field>
                <Field label={/^logo/.test(s.style || '') ? 'Logo tagline' : 'Secondary text'}><input dir="auto" value={s.tagline || ''} onChange={(e) => patch({ tagline: e.target.value })} /></Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Scene style"><select value={s.style || 'caption'} onChange={(e) => patch({ style: e.target.value })}>{STYLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
                  <Field label="Text animation"><select value={s.anim || 'rise'} onChange={(e) => patch({ anim: e.target.value })}><option value="rise">Rise</option><option value="type">Typewriter</option><option value="pop">Pop</option></select></Field>
                </div>
                <Field label="On-screen text"><textarea dir="auto" value={s.caption} onChange={(e) => patch({ caption: e.target.value })} /></Field>
                <Field label="Voiceover script"><textarea dir="auto" value={s.voiceover} onChange={(e) => patch({ voiceover: e.target.value })} /></Field>
                <Field label="Footage / image"><select value={s.assetId} onChange={(e) => patch({ assetId: e.target.value })}><option value="">Colour only</option>{assets?.filter((a) => /^(image|video)/.test(a.mime)).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Seconds"><input type="number" min={0.5} step={0.5} value={s.duration} onChange={(e) => patch({ duration: Math.max(0.5, +e.target.value) })} /></Field>
                  <Field label="Colour"><input type="color" value={s.color} onChange={(e) => patch({ color: e.target.value })} /></Field>
                  <Field label="Accent"><input type="color" value={s.accent || '#38bdf8'} onChange={(e) => patch({ accent: e.target.value })} /></Field>
                  <Field label="Transition"><select value={s.transition} onChange={(e) => patch({ transition: e.target.value })}>{['cut', 'fade', 'slide', 'zoom'].map((x) => <option key={x}>{x}</option>)}</select></Field>
                  <Field label="Background effect"><select value={s.fx ?? (s.decor ? 'orbits' : 'none')} onChange={(e) => patch({ fx: e.target.value })}>{FX.map((x) => <option key={x}>{x}</option>)}</select></Field>
                  <Field label="Motion"><select value={s.motion} onChange={(e) => patch({ motion: e.target.value })}>{['none', 'zoom-in', 'zoom-out', 'pan'].map((x) => <option key={x}>{x}</option>)}</select></Field>
                </div>
              </div>
            </Card>}
            <Card title="Brand intro & outro"><div className="space-y-2"><Field label="Intro line"><input value={doc.intro} onChange={(e) => change({ ...doc, intro: e.target.value })} /></Field><Field label="Outro / disclosure line"><input value={doc.outro} onChange={(e) => change({ ...doc, outro: e.target.value })} /></Field></div></Card>
            <Card title="Audio mixer">
              {doc.audio.map((x: any) => <div key={x.id} className="border border-[var(--line)] rounded-lg p-2 mb-2"><div className="truncate text-xs">{assets?.find((a) => a.id === x.assetId)?.name}</div><div className="muted text-[11px] truncate">{assets?.find((a) => a.id === x.assetId)?.license || '⚠ No licence recorded — blocks export'}</div>
                <Field label={`Volume ${Math.round(x.volume * 100)}%`}><input type="range" min={0} max={1} step={0.05} value={x.volume} onChange={(e) => change({ ...doc, audio: doc.audio.map((a: any) => (a.id === x.id ? { ...a, volume: +e.target.value } : a)) })} /></Field>
                <div className="flex gap-2 items-end"><Field label="Start (s)"><input type="number" min={0} step={0.5} value={x.start} onChange={(e) => change({ ...doc, audio: doc.audio.map((a: any) => (a.id === x.id ? { ...a, start: +e.target.value } : a)) })} /></Field><button className="btn sm danger icon" aria-label="Remove audio" onClick={() => change({ ...doc, audio: doc.audio.filter((a: any) => a.id !== x.id) })}><Trash2 size={12} /></button></div></div>)}
              <select aria-label="Add from music library" value="" onChange={(e) => e.target.value && addAudio(e.target.value)}><option value="">+ From licensed library</option>{assets?.filter((a) => a.mime.startsWith('audio')).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
              <label className="btn sm mt-2"><Upload size={12} />Upload audio<input hidden type="file" accept="audio/*" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; if (!(await confirm(`Confirm you own or hold a licence to use "${f.name}" in advertising. This is recorded with your name.`))) return; const a = await run(() => uploadAsset(f, { projectId: cur.projectId, license: 'Uploader attests ownership or advertising licence' })); if (a) addAudio(a.id); }} /></label>
              <div className="mt-3">{voiceModels.length ? <div className="flex gap-2"><select value={ttsModel} onChange={(e) => setTts(e.target.value)} aria-label="Voice model"><option value="">Voice model</option>{voiceModels.map((m: any) => <option key={m.model}>{m.model}</option>)}</select><button className="btn" disabled={!ttsModel || !s?.voiceover} onClick={tts}><Mic size={13} />Voice scene</button></div> : <p className="muted text-xs m-0"><Badge s="NOT CONNECTED">AI voice: NOT CONNECTED</Badge> <a href="#/integrations" style={{ color: 'var(--c)' }}>Configure</a></p>}</div>
            </Card>
            <Card title="Subtitles">
              <div className="flex gap-1.5 flex-wrap mb-2"><button className="btn sm" onClick={captions}><Captions size={12} />Generate from scenes</button><button className="btn sm" disabled={!doc.subtitles.length} onClick={() => srt(false)}>SRT</button><button className="btn sm" disabled={!doc.subtitles.length} onClick={() => srt(true)}>VTT</button><label className="btn sm">Import SRT<input hidden type="file" accept=".srt,.vtt" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; f && importSrt(f); }} /></label></div>
              <div className="max-h-56 overflow-auto space-y-1.5">{doc.subtitles.map((x: any, i: number) => <div key={i} className="flex gap-1.5"><span className="muted text-[11px] w-16 flex-none">{x.start.toFixed(1)}–{x.end.toFixed(1)}</span><input dir="auto" value={x.text} aria-label={`Subtitle ${i + 1}`} onChange={(e) => change({ ...doc, subtitles: doc.subtitles.map((a: any, j: number) => (j === i ? { ...a, text: e.target.value } : a)) })} /></div>)}</div>
            </Card>
            <NativeVideoPanel projectId={cur.projectId} onImported={(a, seconds) => { change({ ...doc, scenes: [...doc.scenes, scene({ title: 'Imported clip', assetId: a.id, duration: seconds, motion: 'none' })] }); setSel(doc.scenes.length); }} />
            {can('creative.write') && <button className="btn danger" onClick={async () => { if (await confirm('Delete this video?')) { if (await run(() => api(`/creatives/${cur.id}`, 'DELETE'), 'Deleted')) { setCur(null); setDoc(null); } } }}><Trash2 size={14} />Delete video</button>}
          </>}
        </aside>
      </div>
      {doc && view === 'preview' && <Card title="Timeline" className="mt-3" action={<span className="muted text-xs">Click to seek · drag a clip’s right edge to change its length</span>}>
        <div className="timeline">
          <span>Time</span><div className="ruler" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); seek(((e.clientX - r.left) / r.width) * len); }}>{Array.from({ length: Math.floor(len / Math.max(1, Math.ceil(len / 12))) + 1 }, (_, i) => i * Math.max(1, Math.ceil(len / 12))).map((x) => <i key={x} style={{ left: pct(x) }}>{x}s</i>)}</div>
          <span>Video</span><div className="track">{doc.scenes.map((x: any, i: number) => { const left = acc; acc += x.duration; return <div key={x.id} className="clip !p-0" style={{ left: pct(left), width: pct(x.duration), background: i === sel ? 'var(--a)' : '#1c2857' }}><button className="clip-hit" onClick={() => { setSel(i); seek(left + Math.min(0.8, x.duration / 2)); }}>{i + 1}. {x.title}</button><span className="resize" role="separator" aria-label={`Resize scene ${i + 1}`} onPointerDown={(e) => startResize(e, i)} /></div>; })}<em style={{ left: pct(t) }} /></div>
          <span>Text</span><div className="track">{doc.scenes.map((x: any) => { const left = textAt; textAt += x.duration; return x.caption ? <span key={x.id} dir="auto" className="clip" style={{ left: pct(left), width: pct(x.duration), background: '#263a6b' }}>{x.caption}</span> : null; })}<em style={{ left: pct(t) }} /></div>
          <span>Subtitles</span><div className="track">{doc.subtitles.map((x: any, i: number) => <span key={i} dir="auto" className="clip" style={{ left: pct(x.start), width: pct(x.end - x.start), background: '#0f5e66' }}>{x.text}</span>)}<em style={{ left: pct(t) }} /></div>
          {(doc.audio.length ? doc.audio : [null]).map((x: any, i: number) => <Fragment key={x?.id || i}><span>Audio {i + 1}</span><div className="track">{x && <span className="clip" style={{ left: pct(x.start), right: 0, background: '#4c2a7a' }}>{assets?.find((a) => a.id === x.assetId)?.name}</span>}<em style={{ left: pct(t) }} /></div></Fragment>)}
        </div>
      </Card>}
      <CommandBar projectId={projectId} creativeId={cur?.id} onResult={async (r) => { await onCommand(r); if (r.action === 'preview') setView('preview'); }} />
    </div>
  );
}
