// The ten-stage production whiteboard. Every stage does real work against the same APIs and engine as the editor.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ReactFlow, Background } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Play, RotateCcw, Square } from 'lucide-react';
import { api, useApi, useApp, store } from './lib';
import { Card, Badge, Field } from './ui';
import { supports, outSize, loadFonts, total, FX, Format } from './engine';

export const STAGES = ['Command Input', 'Script', 'Storyboard', 'Scene Builder', 'Asset Manager', 'Animation Engine', 'Subtitle Engine', 'Compliance Review', 'Render', 'Export'];
type Node = { status: string; logs: string[] };
export type Host = {
  projectId: string;
  show: (creative: any) => void;
  flush: () => Promise<boolean>;
  render: (creative: any, format: Format, signal: AbortSignal, progress: (n: number) => void) => Promise<any>;
  store: (creative: any, out: any) => Promise<any>;
  download: (e: any) => Promise<void>;
};
const fresh = (): Node[] => STAGES.map(() => ({ status: 'idle', logs: [] }));
const DEFAULTS = { command: '/cinematic ARe Technology 15s', lines: '', template: '', duration: '', aspect: '', transition: '', motion: '', anim: '', fx: '', assetIds: [] as string[], audioId: '', res: '720', fps: '30', subtitles: 'auto', format: 'webm', download: 'yes' };
class Blocked extends Error {}

export default function Pipeline({ host, visible, templates }: { host: Host; visible: boolean; templates: any[] }) {
  const { can } = useApp();
  const { data: assets } = useApi<any[]>('/assets');
  const [set, setSet] = useState<typeof DEFAULTS>(() => { try { return { ...DEFAULTS, ...JSON.parse(store.getItem('titanx.pipeline') || '{}') }; } catch { return DEFAULTS; } });
  const [nodes, setNodes] = useState<Node[]>(fresh), [sel, setSel] = useState(0), [busy, setBusy] = useState(false), [progress, setProgress] = useState(0);
  const ctx = useRef<any>({}), abort = useRef<AbortController | null>(null), live = useRef(set); live.current = set;
  const hostRef = useRef(host); hostRef.current = host;
  useEffect(() => { store.setItem('titanx.pipeline', JSON.stringify(set)); }, [set]);
  useEffect(() => () => abort.current?.abort(), []);
  const [narrow, setNarrow] = useState(innerWidth < 1100);
  useEffect(() => { const f = () => setNarrow(innerWidth < 1100); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  const change = (k: keyof typeof DEFAULTS, v: any) => setSet((s) => ({ ...s, [k]: v }));
  const patch = (i: number, p: Partial<Node>) => setNodes((n) => n.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const log = (i: number, msg: string) => setNodes((n) => n.map((x, j) => (j === i ? { ...x, logs: [...x.logs, `${new Date().toLocaleTimeString()}  ${msg}`] } : x)));

  const overrides = (all: boolean) => { const s = live.current; return { template: s.template, duration: s.duration ? Number(s.duration) : undefined, aspect: s.aspect, ...(all ? { transition: s.transition, motion: s.motion, anim: s.anim, fx: s.fx, lines: s.lines.split('\n') } : {}) }; };
  const plan = (all: boolean, dryRun: boolean) => api('/commands', 'POST', { text: live.current.command, projectId: hostRef.current.projectId || ctx.current.projectId || undefined, assetIds: live.current.assetIds, overrides: overrides(all), dryRun });
  const creative = async () => { const c = (await api('/creatives?kind=video')).find((x: any) => x.id === ctx.current.creativeId); if (!c) throw new Error('No video yet. Run from Scene Builder.'); return c; };
  const update = async (doc: any) => { const c = await api(`/creatives/${ctx.current.creativeId}`, 'PUT', { doc }); hostRef.current.show(c); return c; };

  const exec: ((i: number, signal: AbortSignal) => Promise<void>)[] = [
    async (i) => {
      const r = await plan(false, true);
      if (r.action !== 'plan') throw new Error('This stage needs a command that creates a video, e.g. /cinematic ARe 15s');
      ctx.current.plan = r.plan;
      log(i, `Understood: ${r.plan.template} · ${r.plan.duration}s · ${r.plan.aspect} · language ${r.plan.lang}`);
    },
    async (i) => {
      const r = await plan(true, true); ctx.current.preview = r;
      log(i, `Concept: ${r.concept.title} — ${r.concept.summary}`); log(i, r.concept.source);
      r.concept.script.forEach((x: any) => log(i, `${x.at}s  ${x.narration || x.onScreen || '(visual only)'}`));
    },
    async (i) => {
      const r = ctx.current.preview;
      r.concept.script.forEach((x: any, n: number) => log(i, `Scene ${n + 1} “${x.title}” ${x.at}–${+(x.at + x.seconds).toFixed(2)}s · ${x.look}`));
    },
    async (i) => {
      if (ctx.current.creativeId) {
        const old = await creative(); const r = await plan(true, true);
        await update({ ...r.doc, audio: old.doc.audio });
        log(i, `Rebuilt ${r.doc.scenes.length} scene(s) in “${old.name}”.`);
      } else {
        const r = await plan(true, false); ctx.current.creativeId = r.creativeId; ctx.current.projectId = r.projectId;
        const c = await creative(); hostRef.current.show(c); log(i, `Saved “${c.name}” with ${c.doc.scenes.length} scene(s).`);
      }
    },
    async (i) => {
      const c = await creative(), s = live.current, all = await api('/assets');
      const visuals = s.assetIds.map((id) => all.find((a: any) => a.id === id)).filter(Boolean);
      if (visuals.length !== s.assetIds.length) throw new Error('A selected asset no longer exists.');
      const scenes = c.doc.scenes.map((x: any, n: number) => (visuals.length ? { ...x, assetId: visuals[n % visuals.length].id } : x));
      let audio = c.doc.audio;
      if (s.audioId) { const a = all.find((x: any) => x.id === s.audioId); if (!a) throw new Error('The selected audio no longer exists.'); audio = [{ id: 'pipe' + a.id.slice(-6), assetId: a.id, start: 0, volume: 0.8 }]; log(i, a.license ? `Audio: ${a.name} · licence recorded` : `⚠ Audio ${a.name} has no licence; export will be blocked.`); }
      else log(i, audio.length ? `Keeping ${audio.length} audio track(s).` : 'No audio selected; the video will be silent.');
      log(i, visuals.length ? `Placed ${visuals.length} image/video asset(s) across ${scenes.length} scene(s).` : 'No images selected; using generated backgrounds.');
      await update({ ...c.doc, scenes, audio });
    },
    async (i) => {
      const c = await creative(), s = live.current, doc = { ...c.doc, fps: Number(s.fps), res: Number(s.res) }, size = outSize(doc);
      if (!(await supports(s.format as Format, size, doc.audio.length > 0))) throw new Error(`This browser cannot encode ${s.format.toUpperCase()} at ${size.join('×')}${doc.audio.length ? ' with audio' : ''}. Choose another format or resolution.`);
      await loadFonts(doc); await update(doc);
      log(i, `${size.join('×')} at ${doc.fps} fps · ${Math.round(total(doc) * doc.fps)} frames · ${s.format.toUpperCase()} encoder available.`);
    },
    async (i) => {
      const c = await creative(), s = live.current, want = s.subtitles === 'on' || (s.subtitles === 'auto' && (ctx.current.plan?.subtitles || c.doc.subtitles.length > 0));
      let at = 0;
      const subtitles = want ? c.doc.scenes.map((x: any) => { const sub = { start: +at.toFixed(2), end: +(at + x.duration).toFixed(2), text: x.voiceover || [x.caption, x.tagline].filter(Boolean).join('. ') }; at += x.duration; return sub; }).filter((x: any) => x.text) : [];
      await update({ ...c.doc, subtitles }); log(i, want ? `${subtitles.length} subtitle cue(s) timed to scenes.` : 'Subtitles off.');
    },
    async (i) => {
      if (!(await hostRef.current.flush())) throw new Error('Could not save the latest edits.');
      const c = await creative(), g = await api(`/projects/${c.projectId}/gate?creativeId=${c.id}`);
      log(i, `Screening: ${g.evaluation.status}${g.evaluation.regulated ? ' (regulated)' : ''}`);
      g.evaluation.findings.filter((f: any) => f.severity !== 'info').forEach((f: any) => log(i, `${f.severity}: ${f.message}`));
      if (!g.allowed) throw new Blocked(g.reasons.join(' '));
      log(i, 'Export gate passed.');
    },
    async (i, signal) => {
      const c = await creative(); ctx.current.out = null; let last = -20;
      ctx.current.out = { ...(await hostRef.current.render(c, live.current.format as Format, signal, (p) => { setProgress(p); if (p - last >= 20) { last = p; log(i, `Encoding ${p}%`); } })), updated: c.updated };
      log(i, `Encoded ${(ctx.current.out.blob.size / 1024).toFixed(0)} KB · ${ctx.current.out.mime}`);
    },
    async (i, signal) => {
      const c = await creative(), out = ctx.current.out;
      if (!out || out.updated !== c.updated) throw new Error('The video changed since it was rendered. Retry from Render.');
      signal.throwIfAborted();
      const e = await hostRef.current.store(c, out); log(i, `Saved ${e.filename} to Approvals & Exports.`);
      if (live.current.download === 'yes') { await hostRef.current.download(e); log(i, 'Download started.'); }
    },
  ];

  const run = async (from: number) => {
    if (abort.current) return;
    const ac = new AbortController(); abort.current = ac; setBusy(true); setProgress(0);
    if (from === 0) ctx.current = {};
    setNodes((n) => n.map((x, i) => (i >= from ? { status: 'idle', logs: [] } : x)));
    for (let i = from; i < STAGES.length; i++) {
      try {
        ac.signal.throwIfAborted();
        patch(i, { status: 'running' }); setSel(i);
        await exec[i](i, ac.signal);
        ac.signal.throwIfAborted();
        patch(i, { status: 'succeeded' });
      } catch (e: any) {
        const cancelled = e.name === 'AbortError';
        patch(i, { status: cancelled ? 'cancelled' : e instanceof Blocked ? 'blocked' : 'failed' });
        log(i, cancelled ? 'Cancelled. Nothing further was run or exported.' : e.message);
        break;
      }
    }
    abort.current = null; setBusy(false);
  };

  const submit = async () => { try { const c = await creative(); await api(`/projects/${c.projectId}/submit`, 'POST', { creativeId: c.id }); log(7, 'Submitted for human review. A reviewer other than you must approve; then press Retry.'); } catch (e: any) { log(7, e.message); } };
  const flowNodes = useMemo(() => STAGES.map((label, i) => {
    const cols = narrow ? 2 : 5, row = Math.floor(i / cols), col = i % cols;
    return { id: String(i), position: { x: (row % 2 ? cols - 1 - col : col) * 205, y: row * 100 }, data: { label: <div data-testid={`stage-${i}`} data-status={nodes[i].status}><b>{i + 1}. {label}</b><div className="muted">{nodes[i].status}{nodes[i].status === 'running' && i === 8 ? ` ${progress}%` : ''}</div></div> }, className: `wf-node ${nodes[i].status}`, sourcePosition: 'right' as any, targetPosition: 'left' as any, selected: i === sel };
  }), [nodes, sel, narrow, progress]);
  const edges = STAGES.slice(1).map((_, i) => ({ id: 'e' + i, source: String(i), target: String(i + 1), animated: nodes[i + 1].status === 'running' }));

  const pickOne = (k: keyof typeof DEFAULTS, label: string, options: [string, string][]) => <Field label={label}><select value={set[k] as string} onChange={(e) => change(k, e.target.value)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>;
  const plain = (list: string[], first = 'As the command says'): [string, string][] => [['', first], ...list.map((x) => [x, x] as [string, string])];
  const settings = [
    <Field label="Command (Bangla or English)"><textarea dir="auto" value={set.command} onChange={(e) => change('command', e.target.value)} /></Field>,
    <Field label="Your script lines, one per scene (optional; replaces template lines)"><textarea dir="auto" value={set.lines} onChange={(e) => change('lines', e.target.value)} /></Field>,
    <div className="grid grid-cols-3 gap-2">{pickOne('template', 'Template', [['', 'As the command says'], ...templates.map((t) => [t.id, t.name] as [string, string])])}<Field label="Seconds (5–60)"><input type="number" min={5} max={60} value={set.duration} placeholder="auto" onChange={(e) => change('duration', e.target.value)} /></Field>{pickOne('aspect', 'Shape', plain(['16:9', '9:16', '1:1']))}</div>,
    <div className="grid grid-cols-2 gap-2">{pickOne('transition', 'Transition override', plain(['cut', 'fade', 'slide', 'zoom']))}{pickOne('motion', 'Camera motion override', plain(['none', 'zoom-in', 'zoom-out', 'pan']))}{pickOne('anim', 'Typography override', plain(['rise', 'type', 'pop']))}{pickOne('fx', 'Background override', plain(FX))}</div>,
    <div className="space-y-2"><div className="max-h-32 overflow-auto text-xs grid gap-1">{assets?.filter((a) => /^(image|video)/.test(a.mime)).map((a) => <label key={a.id} className="flex gap-1.5"><input type="checkbox" checked={set.assetIds.includes(a.id)} onChange={(e) => change('assetIds', e.target.checked ? [...set.assetIds, a.id] : set.assetIds.filter((x) => x !== a.id))} />{a.name}</label>)}</div>{pickOne('audioId', 'Audio track', [['', 'None / keep existing'], ...(assets?.filter((a) => a.mime.startsWith('audio')).map((a) => [a.id, a.name] as [string, string]) || [])])}</div>,
    <div className="grid grid-cols-2 gap-2">{pickOne('res', 'Resolution', [['720', '720p'], ['1080', '1080p']])}{pickOne('fps', 'Frame rate', [['30', '30 fps'], ['24', '24 fps']])}</div>,
    pickOne('subtitles', 'Subtitles', [['auto', 'Follow the command'], ['on', 'On'], ['off', 'Off']]),
    <div className="text-xs">Server-side screening, jurisdiction, licence and approval checks. It cannot be switched off.<div className="mt-2 flex gap-2"><button className="btn sm" disabled={!can('project.write') || busy || !ctx.current.creativeId} onClick={submit}>Submit for review</button><a className="btn sm" href="#/reviews">Approval queue</a></div></div>,
    pickOne('format', 'Format (checked against this browser)', [['webm', 'WebM'], ['mp4', 'MP4']]),
    pickOne('download', 'Download after saving', [['yes', 'Yes'], ['no', 'No, keep in Approvals & Exports']]),
  ];
  if (!visible) return null;
  return (
    <div className="space-y-3 pipeline">
      <Card title="Production pipeline" action={<div className="flex gap-2">
        <button className="btn sm primary" disabled={busy || !can('creative.write')} onClick={() => run(0)}><Play size={12} />Run pipeline</button>
        {busy && <button className="btn sm danger" onClick={() => abort.current?.abort()}><Square size={12} />Cancel pipeline</button>}
      </div>}>
        <div className="rounded-xl overflow-hidden flow-wrap-sm" style={{ height: narrow ? 520 : 250 }}>
          <ReactFlow key={String(narrow)} nodes={flowNodes} edges={edges} fitView forceColorMode="dark" onNodeClick={(_, n) => setSel(Number(n.id))} nodesDraggable={false} nodesConnectable={false} zoomOnScroll={false} preventScrolling={false}><Background /></ReactFlow>
        </div>
        <div className="flex gap-1 flex-wrap mt-2">{STAGES.map((l, i) => <button key={l} className={`btn sm ${i === sel ? 'primary' : ''}`} onClick={() => setSel(i)} aria-label={`Open stage ${l}`}>{i + 1}</button>)}</div>
      </Card>
      <Card title={`${sel + 1}. ${STAGES[sel]}`} action={<div className="flex gap-2 items-center"><Badge s={nodes[sel].status}>{nodes[sel].status}</Badge><button className="btn sm" disabled={busy || (sel > 0 && nodes[sel - 1].status !== 'succeeded')} onClick={() => run(sel)}><RotateCcw size={12} />Retry from here</button></div>}>
        {settings[sel]}
        <pre data-testid="stage-log" className="text-[11px] whitespace-pre-wrap max-h-48 overflow-auto bg-black/30 rounded-lg p-2 mt-3 mb-0" aria-live="polite">{nodes[sel].logs.join('\n') || 'No log yet. Logs are kept for this session.'}</pre>
      </Card>
    </div>
  );
}
