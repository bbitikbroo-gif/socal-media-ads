import { useEffect, useRef, useState } from 'react';
import { Plus, Type, Square, ImagePlus, Trash2, ArrowUp, ArrowDown, Eye, EyeOff, Save, Download, Send, Eraser, Sparkles } from 'lucide-react';
import { api, useApi, useApp, media, download } from '../lib';
import { Card, PageHead, Field, Badge, Empty, ProjectSelect, when } from '../ui';
import { uploadAsset } from './Library';

export const PRESETS = ['1080x1080', '1080x1350', '1080x1920', '1920x1080', '1200x628'];
const rid = () => Math.random().toString(36).slice(2, 9);
const dims = (p: string) => p.split('x').map(Number);
export const isRtl = (s: string) => /[\u0590-\u08FF]/.test(s);

export function useImages(assets: any[] | null) {
  const cache = useRef<Record<string, HTMLImageElement>>({});
  const [, setN] = useState(0);
  for (const a of assets || []) if (a.mime.startsWith('image') && !cache.current[a.id]) { const i = new Image(); i.onload = () => setN((n) => n + 1); i.src = media(a); cache.current[a.id] = i; }
  return cache.current;
}
export function wrapText(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const out: string[] = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(' ')) { const next = line ? line + ' ' + word : word; if (ctx.measureText(next).width > width && line) { out.push(line); line = word; } else line = next; }
    out.push(line);
  }
  return out;
}
function draw(ctx: CanvasRenderingContext2D, doc: any, images: Record<string, HTMLImageElement>) {
  const [W, H] = dims(doc.preset);
  ctx.save(); ctx.clearRect(0, 0, W, H); ctx.fillStyle = doc.bg; ctx.fillRect(0, 0, W, H);
  for (const l of doc.layers) {
    if (l.hidden) continue;
    ctx.save(); ctx.globalAlpha = l.opacity ?? 1;
    if (l.type === 'image') {
      const img = images[l.assetId], c = l.fx || {};
      ctx.filter = `brightness(${c.brightness ?? 100}%) contrast(${c.contrast ?? 100}%) saturate(${c.saturate ?? 100}%) hue-rotate(${c.hue ?? 0}deg) blur(${c.blur ?? 0}px)`;
      if (img?.complete && img.naturalWidth) { // cover-fit inside the layer box
        const s = Math.max(l.w / img.naturalWidth, l.h / img.naturalHeight), sw = l.w / s, sh = l.h / s;
        ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, l.x, l.y, l.w, l.h);
      }
    } else if (l.type === 'rect') { ctx.fillStyle = l.color; ctx.beginPath(); ctx.roundRect(l.x, l.y, l.w, l.h, l.radius || 0); ctx.fill(); }
    else {
      ctx.fillStyle = l.color; ctx.font = `${l.weight} ${l.size}px "${l.font}", sans-serif`; ctx.textBaseline = 'top';
      const rtl = isRtl(l.text); ctx.direction = rtl ? 'rtl' : 'ltr'; ctx.textAlign = l.align;
      const x = l.align === 'center' ? l.x + l.w / 2 : l.align === 'right' ? l.x + l.w : l.x;
      wrapText(ctx, l.text, l.w).forEach((t, i) => ctx.fillText(t, x, l.y + i * l.size * 1.2));
    }
    ctx.restore();
  }
  ctx.restore();
}
function watermark(ctx: CanvasRenderingContext2D, W: number, H: number) {
  ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(-Math.PI / 7); ctx.font = `800 ${W / 13}px sans-serif`; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 3;
  for (const y of [-H / 3, 0, H / 3]) { ctx.strokeText('DRAFT — NOT APPROVED', 0, y); ctx.fillText('DRAFT — NOT APPROVED', 0, y); }
  ctx.restore();
}

export default function ImageStudio({ args }: { args: string[] }) {
  const { run, can, confirm, toast } = useApp();
  const { data: creatives } = useApi<any[]>('/creatives?kind=image');
  const { data: assets } = useApi<any[]>('/assets');
  const { data: agents } = useApi('/agents');
  const [projectId, setProject] = useState('');
  const [cur, setCur] = useState<any>(null), [doc, setDoc] = useState<any>(null), [dirty, setDirty] = useState(false), [sel, setSel] = useState('');
  const [prompt, setPrompt] = useState(''), [model, setModel] = useState(''), [tol, setTol] = useState(40), [scale, setScale] = useState(1), [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null), drag = useRef<any>(null);
  const images = useImages(assets);
  const { data: gate } = useApi(cur ? `/projects/${cur.projectId}/gate?creativeId=${cur.id}` : null);
  const load = (c: any) => { setCur(c); setDoc(structuredClone(c.doc)); setProject(c.projectId); setDirty(false); setSel(''); };
  useEffect(() => { if (args[0] && creatives && !cur) { const c = creatives.find((x) => x.id === args[0]); if (c) load(c); } }, [creatives, args[0]]);
  useEffect(() => { // keep version history fresh without discarding local edits
    const c = creatives?.find((x) => x.id === cur?.id); if (c && c.updated !== cur.updated && !dirty) load(c);
  }, [creatives]);
  const regulatedDraft = gate?.evaluation.regulated && (!gate.allowed || dirty);
  useEffect(() => {
    const el = canvas.current; if (!el || !doc) return;
    const [W, H] = dims(doc.preset); el.width = W; el.height = H;
    const ctx = el.getContext('2d')!; draw(ctx, doc, images);
    const l = doc.layers.find((x: any) => x.id === sel);
    if (l) { ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = W / 300; ctx.setLineDash([12, 8]); ctx.strokeRect(l.x, l.y, l.w, l.h); ctx.setLineDash([]); ctx.fillStyle = '#22d3ee'; ctx.fillRect(l.x + l.w - W / 60, l.y + l.h - W / 60, W / 30, W / 30); }
    if (regulatedDraft) watermark(ctx, W, H);
  });

  const change = (d: any) => { setDoc(d); setDirty(true); };
  const layer = doc?.layers.find((l: any) => l.id === sel);
  const patch = (p: any) => change({ ...doc, layers: doc.layers.map((l: any) => (l.id === sel ? { ...l, ...p } : l)) });
  const add = (l: any) => { const id = rid(); const [W, H] = dims(doc.preset); change({ ...doc, layers: [...doc.layers, { id, x: W * 0.1, y: H * 0.4, w: W * 0.8, h: H * 0.2, opacity: 1, ...l }] }); setSel(id); };
  const addImage = (assetId: string) => { const [W, H] = dims(doc.preset); add({ type: 'image', assetId, x: 0, y: 0, w: W, h: H, fx: {} }); };

  const create = async () => {
    const c = await run(() => api('/creatives', 'POST', { projectId, kind: 'image', name: `Design ${(creatives?.length || 0) + 1}`, doc: { preset: '1080x1080', bg: '#111a3a', layers: [] } }), 'Design created');
    if (c) load(c);
  };
  const save = async () => { const c = await run(() => api(`/creatives/${cur.id}`, 'PUT', { doc, name: cur.name }), 'Saved'); if (c) { setCur(c); setDirty(false); } return c; };
  const resize = (preset: string) => {
    const [W, H] = dims(doc.preset), [nw, nh] = dims(preset), s = Math.min(nw / W, nh / H);
    change({ ...doc, preset, layers: doc.layers.map((l: any) => l.type === 'image' && l.w >= W && l.h >= H ? { ...l, x: 0, y: 0, w: nw, h: nh } : { ...l, x: ((l.x + l.w / 2) / W) * nw - (l.w * s) / 2, y: ((l.y + l.h / 2) / H) * nh - (l.h * s) / 2, w: l.w * s, h: l.h * s, size: l.size && Math.round(l.size * s) }) });
  };
  const point = (e: any) => { const el = canvas.current!, r = el.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * el.width, ((e.clientY - r.top) / r.height) * el.height]; };
  const down = (e: any) => {
    const [x, y] = point(e), [W] = dims(doc.preset);
    if (layer && Math.abs(x - (layer.x + layer.w)) < W / 25 && Math.abs(y - (layer.y + layer.h)) < W / 25) drag.current = { resize: true };
    else { const hit = [...doc.layers].reverse().find((l: any) => !l.hidden && x >= l.x && x <= l.x + l.w && y >= l.y && y <= l.y + l.h); setSel(hit?.id || ''); drag.current = hit ? { dx: x - hit.x, dy: y - hit.y } : null; }
    (e.target as any).setPointerCapture(e.pointerId);
  };
  const move = (e: any) => { if (!drag.current || !layer) return; const [x, y] = point(e); patch(drag.current.resize ? { w: Math.max(20, x - layer.x), h: Math.max(20, y - layer.y) } : { x: Math.round(x - drag.current.dx), y: Math.round(y - drag.current.dy) }); };

  // Flood fill from the borders: removes plain backgrounds. Saves a new PNG; the original is untouched.
  const removeBackground = async () => {
    const img = images[layer.assetId]; if (!img?.naturalWidth) return;
    const s = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = img.naturalWidth * s; c.height = img.naturalHeight * s;
    const ctx = c.getContext('2d')!; ctx.drawImage(img, 0, 0, c.width, c.height);
    const d = ctx.getImageData(0, 0, c.width, c.height), px = d.data, W = c.width, H = c.height, ref = [px[0], px[1], px[2]];
    const seen = new Uint8Array(W * H), stack: number[] = [];
    for (let x = 0; x < W; x++) stack.push(x, x + (H - 1) * W);
    for (let y = 0; y < H; y++) stack.push(y * W, y * W + W - 1);
    while (stack.length) {
      const i = stack.pop()!; if (seen[i]) continue; seen[i] = 1;
      if (Math.hypot(px[i * 4] - ref[0], px[i * 4 + 1] - ref[1], px[i * 4 + 2] - ref[2]) > tol) continue;
      px[i * 4 + 3] = 0;
      if (i % W) stack.push(i - 1); if (i % W < W - 1) stack.push(i + 1); if (i >= W) stack.push(i - W); if (i < W * (H - 1)) stack.push(i + W);
    }
    ctx.putImageData(d, 0, 0);
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'));
    const a = await run(() => uploadAsset(blob, { name: 'cutout.png', projectId: cur.projectId, parentId: layer.assetId, license: assets?.find((x) => x.id === layer.assetId)?.license || '' }), 'Background removed (new asset saved)');
    if (a) patch({ assetId: a.id });
  };
  const generate = async () => {
    if (!(await confirm('This calls a paid image API. Approve this spend?'))) return;
    const [provider, m] = model.split('|'); setBusy(true);
    const a = await run(() => api('/ai/image', 'POST', { projectId: cur.projectId, prompt, provider, model: m, approvePaid: true, sourceAssetId: layer?.type === 'image' ? layer.assetId : undefined }), 'Image generated');
    if (a) addImage(a.id);
    setBusy(false);
  };
  const exportPng = async () => {
    if (dirty && !(await save())) return;
    const g = await api(`/projects/${cur.projectId}/gate?creativeId=${cur.id}`);
    if (!g.allowed) return toast('Export blocked. ' + g.reasons.join(' '), true);
    const [W, H] = dims(doc.preset); const c = document.createElement('canvas'); c.width = W * scale; c.height = H * scale;
    const ctx = c.getContext('2d')!; ctx.scale(scale, scale); draw(ctx, doc, images);
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'));
    const fd = new FormData(); fd.append('projectId', cur.projectId); fd.append('creativeId', cur.id); fd.append('file', blob, `${cur.name}-${W * scale}x${H * scale}.png`);
    await run(async () => { const e = await api('/exports', 'POST', fd); await download(e.id, e.filename); }, 'Exported');
  };
  const num = (k: string, label: string) => <Field label={label}><input type="number" value={Math.round(layer[k] ?? 0)} onChange={(e) => patch({ [k]: Number(e.target.value) })} /></Field>;
  const imageModels = agents?.models.image || [];

  return (
    <>
      <PageHead title="AI Image Studio" sub="Layered editor with presets, colour correction and versioned saves.">
        <ProjectSelect value={projectId} onChange={(v) => { setProject(v); setCur(null); setDoc(null); }} />
        <select aria-label="Open design" style={{ width: 'auto' }} value={cur?.id || ''} onChange={(e) => { const c = creatives!.find((x) => x.id === e.target.value); if (c) load(c); }}><option value="">Open design…</option>{creatives?.filter((c) => !projectId || c.projectId === projectId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        {can('creative.write') && <button className="btn primary" disabled={!projectId} onClick={create}><Plus size={15} />New design</button>}
      </PageHead>
      {!doc ? <Card><Empty>{projectId ? 'Open or create a design.' : 'Select a project first. Designs belong to projects so compliance can be applied.'}</Empty></Card> :
        <div className="grid gap-3 xl:grid-cols-[1fr_330px] items-start">
          <div className="space-y-3 min-w-0">
            <Card>
              <div className="flex gap-2 flex-wrap mb-3 items-center">
                <input aria-label="Design name" value={cur.name} onChange={(e) => { setCur({ ...cur, name: e.target.value }); setDirty(true); }} style={{ width: 160 }} />
                <select aria-label="Canvas preset" value={doc.preset} onChange={(e) => resize(e.target.value)} style={{ width: 'auto' }}>{PRESETS.map((p) => <option key={p} value={p}>{p.replace('x', ' × ')}</option>)}</select>
                <input type="color" aria-label="Background colour" value={doc.bg} onChange={(e) => change({ ...doc, bg: e.target.value })} />
                <button className="btn sm" onClick={() => add({ type: 'text', text: 'Your headline', size: 90, color: '#ffffff', font: 'Space Grotesk Variable', weight: 700, align: 'center' })}><Type size={13} />Text</button>
                <button className="btn sm" onClick={() => add({ type: 'rect', color: '#2563eb', radius: 24, h: 120 })}><Square size={13} />Shape</button>
                <select aria-label="Add image from library" style={{ width: 160 }} value="" onChange={(e) => e.target.value && addImage(e.target.value)}><option value="">+ Image from library</option>{assets?.filter((a) => a.mime.startsWith('image')).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
                <label className="btn sm"><ImagePlus size={13} />Upload<input hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; const a = await run(() => uploadAsset(f, { projectId: cur.projectId })); if (a) addImage(a.id); }} /></label>
              </div>
              <div className="stage"><canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={() => (drag.current = null)} aria-label="Design canvas" /></div>
              <div className="flex gap-2 flex-wrap mt-3 items-center">
                {gate && (gate.allowed && !dirty ? <Badge s="ok">Export unlocked</Badge> : <Badge s={gate.allowed ? 'warn' : 'blocked'}>{gate.allowed ? 'Unsaved changes' : gate.evaluation.status !== 'Eligible for Human Review' ? gate.evaluation.status : 'Awaiting approval'}</Badge>)}
                <div className="flex-1" />
                <button className="btn" onClick={save} disabled={!can('creative.write')}><Save size={14} />Save</button>
                <button className="btn" disabled={!can('project.write')} onClick={async () => { if (dirty && !(await save())) return; await run(() => api(`/projects/${cur.projectId}/submit`, 'POST', { creativeId: cur.id }), 'Submitted for review'); }}><Send size={14} />Submit</button>
                <select aria-label="Export resolution" value={scale} onChange={(e) => setScale(+e.target.value)} style={{ width: 'auto' }}><option value={1}>1×</option><option value={2}>2× high-res</option></select>
                <button className="btn primary" onClick={exportPng} disabled={!can('export')}><Download size={14} />Export PNG</button>
              </div>
              {gate && !gate.allowed && <p className="muted text-xs mb-0">{gate.reasons.join(' ')}</p>}
            </Card>
            <Card title="AI text-to-image / image-to-image" action={<Badge s={imageModels.length ? 'CONNECTED' : 'NOT CONNECTED'} />}>
              {imageModels.length ? <div className="space-y-2">
                <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Describe the image. A selected image layer is used as the source." />
                <div className="flex gap-2 flex-wrap"><select value={model} onChange={(e) => setModel(e.target.value)} style={{ width: 'auto' }} aria-label="Image model"><option value="">Choose model</option>{imageModels.map((m: any) => <option key={m.model} value={`${m.provider}|${m.model}`}>{m.model}</option>)}</select><button className="btn primary" disabled={busy || !model || !prompt || !can('ai')} onClick={generate}><Sparkles size={14} />{busy ? 'Generating…' : 'Generate (paid)'}</button></div>
              </div> : <p className="m-0 muted">No image provider is connected. <a href="#/integrations" style={{ color: 'var(--c)' }}>Configure OpenAI or Gemini</a>. The editor works without AI.</p>}
            </Card>
          </div>
          <div className="space-y-3 min-w-0">
            <Card title="Layers">{doc.layers.length ? [...doc.layers].reverse().map((l: any) => {
              const i = doc.layers.indexOf(l);
              const swap = (j: number) => { if (j < 0 || j >= doc.layers.length) return; const a = [...doc.layers]; [a[i], a[j]] = [a[j], a[i]]; change({ ...doc, layers: a }); };
              return <div key={l.id} className={`flex items-center gap-1 rounded-lg p-1 ${sel === l.id ? 'bg-white/10' : ''}`}>
                <button className="btn sm flex-1 !justify-start min-w-0 overflow-hidden" onClick={() => setSel(l.id)}>{l.type === 'text' ? l.text.slice(0, 18) : l.type}</button>
                <button className="btn sm icon" aria-label="Move up" onClick={() => swap(i + 1)}><ArrowUp size={12} /></button>
                <button className="btn sm icon" aria-label="Move down" onClick={() => swap(i - 1)}><ArrowDown size={12} /></button>
                <button className="btn sm icon" aria-label="Toggle visibility" onClick={() => change({ ...doc, layers: doc.layers.map((x: any) => (x.id === l.id ? { ...x, hidden: !x.hidden } : x)) })}>{l.hidden ? <EyeOff size={12} /> : <Eye size={12} />}</button>
                <button className="btn sm icon danger" aria-label="Delete layer" onClick={() => change({ ...doc, layers: doc.layers.filter((x: any) => x.id !== l.id) })}><Trash2 size={12} /></button>
              </div>;
            }) : <span className="muted">No layers.</span>}</Card>
            {layer && <Card title="Properties">
              <div className="grid grid-cols-2 gap-2">{num('x', 'X')}{num('y', 'Y')}{num('w', 'Width')}{num('h', 'Height')}</div>
              <Field label="Opacity"><input type="range" min={0} max={1} step={0.05} value={layer.opacity} onChange={(e) => patch({ opacity: +e.target.value })} /></Field>
              {layer.type === 'text' && <div className="space-y-2 mt-2">
                <Field label="Text"><textarea dir="auto" value={layer.text} onChange={(e) => patch({ text: e.target.value })} /></Field>
                <div className="grid grid-cols-2 gap-2">{num('size', 'Size')}
                  <Field label="Weight"><select value={layer.weight} onChange={(e) => patch({ weight: +e.target.value })}>{[400, 500, 700, 800].map((w) => <option key={w}>{w}</option>)}</select></Field>
                  <Field label="Font"><select value={layer.font} onChange={(e) => patch({ font: e.target.value })}>{['Space Grotesk Variable', 'Inter Variable', 'Georgia', 'Arial', 'Courier New'].map((w) => <option key={w}>{w}</option>)}</select></Field>
                  <Field label="Align"><select value={layer.align} onChange={(e) => patch({ align: e.target.value })}>{['left', 'center', 'right'].map((w) => <option key={w}>{w}</option>)}</select></Field>
                </div>
              </div>}
              {layer.type !== 'image' && <Field label="Colour"><input type="color" value={layer.color} onChange={(e) => patch({ color: e.target.value })} /></Field>}
              {layer.type === 'image' && <div className="mt-2 space-y-1">
                {([['brightness', 0, 200, 100], ['contrast', 0, 200, 100], ['saturate', 0, 200, 100], ['hue', -180, 180, 0], ['blur', 0, 20, 0]] as const).map(([k, min, max, def]) => <Field key={k} label={`${k}: ${layer.fx?.[k] ?? def}`}><input type="range" min={min} max={max} value={layer.fx?.[k] ?? def} onChange={(e) => patch({ fx: { ...layer.fx, [k]: +e.target.value } })} /></Field>)}
                <Field label={`Background removal tolerance: ${tol}`}><input type="range" min={5} max={120} value={tol} onChange={(e) => setTol(+e.target.value)} /></Field>
                <button className="btn sm" onClick={removeBackground}><Eraser size={13} />Remove plain background</button>
                <p className="muted text-xs">Colour-based removal from the edges; best on solid backdrops.</p>
              </div>}
            </Card>}
            <Card title="Version history">{cur.versions?.length ? <div className="max-h-48 overflow-auto">{cur.versions.map((v: any, i: number) => <div key={i} className="flex justify-between items-center gap-2 py-1"><span className="muted text-xs">{when(v.at)} · {v.by}</span><button className="btn sm" onClick={() => { change(structuredClone(v.doc)); toast('Version loaded. Save to keep it.'); }}>Restore</button></div>)}</div> : <span className="muted">Earlier saves appear here.</span>}
              {can('creative.write') && <button className="btn sm danger mt-2" onClick={async () => { if (await confirm('Delete this design?')) { if (await run(() => api(`/creatives/${cur.id}`, 'DELETE'), 'Deleted')) { setCur(null); setDoc(null); } } }}><Trash2 size={12} />Delete design</button>}
            </Card>
          </div>
        </div>}
    </>
  );
}
