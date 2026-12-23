// Local motion-graphics engine: canvas drawing + MediaRecorder. No network AI; this is not generative video.
import '@fontsource/noto-sans-bengali/bengali-700.css';
import { Output, WebMOutputFormat, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource, canEncodeVideo, canEncodeAudio } from 'mediabunny';
import { media } from './lib';
import { wrapText, isRtl } from './pages/ImageStudio';

export const SIZES: Record<string, [number, number]> = { '16:9': [1280, 720], '9:16': [720, 1280], '1:1': [1080, 1080] };
const FONT = '"Space Grotesk Variable", "Noto Sans Bengali", sans-serif';
// Scenes are laid out in SIZES units; outSize is the encoded pixel size. Videos without `res` keep the original sizes.
export const outSize = (d: any): [number, number] => d.res === 1080 ? (d.aspect === '16:9' ? [1920, 1080] : d.aspect === '9:16' ? [1080, 1920] : [1080, 1080]) : d.res === 720 && d.aspect === '1:1' ? [720, 720] : SIZES[d.aspect];
export const total = (d: any) => d.scenes.reduce((s: number, x: any) => s + x.duration, 0);
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
const backOut = (x: number) => { const t = clamp(x) - 1; return 1 + 2.7 * t * t * t + 1.7 * t * t; };
const graphemes = (s: string) => ((Intl as any).Segmenter ? [...new (Intl as any).Segmenter().segment(s)].map((g: any) => g.segment) : [...s]) as string[];

export const loadFonts = (doc: any) => Promise.all([document.fonts.load(`700 40px "Space Grotesk Variable"`), document.fonts.load(`700 40px "Noto Sans Bengali"`, 'বাংলা ' + JSON.stringify(doc.scenes).slice(0, 500))]).catch(() => {});

function decor(ctx: CanvasRenderingContext2D, W: number, H: number, time: number, accent: string) {
  ctx.save(); ctx.strokeStyle = accent; ctx.fillStyle = accent; const u = Math.min(W, H);
  const g = ctx.createRadialGradient(W * 0.5, H * 0.45, 0, W * 0.5, H * 0.45, u * 0.75);
  g.addColorStop(0, accent + '33'); g.addColorStop(1, accent + '00'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 0.16; ctx.lineWidth = u * 0.003;
  for (let i = 0; i < 4; i++) { ctx.beginPath(); const r = u * (0.24 + i * 0.13), a = time * (0.35 + i * 0.12) * (i % 2 ? -1 : 1); ctx.arc(W / 2, H / 2, r, a, a + Math.PI * 1.25); ctx.stroke(); }
  ctx.fillStyle = accent; ctx.globalAlpha = 0.5;
  for (let i = 0; i < 36; i++) { const x = ((i * 0.618034 + time * 0.012 * (1 + (i % 3))) % 1) * W, y = ((i * 0.414214 + Math.sin(time * 0.6 + i) * 0.02 + 1) % 1) * H; ctx.beginPath(); ctx.arc(x, y, u * 0.0025 * (1 + (i % 3)), 0, 7); ctx.fill(); }
  ctx.restore();
}

function logo(ctx: CanvasRenderingContext2D, W: number, H: number, s: any, t: number, image: any) {
  const u = Math.min(W, H), accent = s.accent || '#38bdf8', cx = W / 2, cy = H * 0.43;
  ctx.save(); ctx.translate(cx, cy);
  // emblem ring draws itself, then pulses
  const ring = ease(t / 1.4), R = u * 0.17 * (1 + 0.012 * Math.sin(t * 3));
  const grad = ctx.createLinearGradient(-R, -R, R, R); grad.addColorStop(0, accent); grad.addColorStop(1, '#a78bfa');
  ctx.strokeStyle = grad; ctx.lineCap = 'round'; ctx.lineWidth = u * 0.012; ctx.shadowColor = accent; ctx.shadowBlur = u * 0.04;
  ctx.beginPath(); ctx.arc(0, 0, R, -Math.PI / 2 + t * 0.5, -Math.PI / 2 + t * 0.5 + Math.PI * 1.85 * ring); ctx.stroke();
  for (let i = 0; i < 3; i++) { const a = t * 1.3 + i * 2.094; ctx.fillStyle = accent; ctx.globalAlpha = ease((t - 0.6) / 0.8); ctx.beginPath(); ctx.arc(Math.cos(a) * R * 1.32, Math.sin(a) * R * 1.32, u * 0.011, 0, 7); ctx.fill(); }
  ctx.globalAlpha = 1;
  const pop = backOut((t - 0.5) / 0.9);
  if (t > 0.5) {
    if (image?.naturalWidth) { const k = (R * 1.4) / Math.max(image.naturalWidth, image.naturalHeight) * pop; ctx.drawImage(image, -image.naturalWidth * k / 2, -image.naturalHeight * k / 2, image.naturalWidth * k, image.naturalHeight * k); }
    else { ctx.scale(pop, pop); ctx.fillStyle = grad; ctx.font = `800 ${R * 1.05}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(graphemes(s.caption || 'A')[0] || '', 0, R * 0.05); }
  }
  ctx.restore();
  // wordmark reveals letter by letter
  const letters = graphemes(s.caption || '');
  let size = u * 0.11; ctx.save(); ctx.font = `700 ${size}px ${FONT}`; ctx.textBaseline = 'middle';
  const wide = ctx.measureText(s.caption || '').width; if (wide > W * 0.86) { size *= (W * 0.86) / wide; ctx.font = `700 ${size}px ${FONT}`; }
  const y = cy + u * 0.31; let x = cx - ctx.measureText(s.caption || '').width / 2;
  ctx.fillStyle = '#fff'; ctx.shadowColor = accent; ctx.shadowBlur = u * 0.02;
  if (isRtl(s.caption || '')) { ctx.globalAlpha = ease((t - 1.2) / 0.8); ctx.textAlign = 'center'; ctx.direction = 'rtl'; ctx.fillText(s.caption, cx, y); }
  else letters.forEach((ch, i) => { const p = ease((t - 1.2 - i * 0.12) / 0.5); ctx.globalAlpha = p; ctx.fillText(ch, x, y + (1 - p) * u * 0.05); x += ctx.measureText(ch).width; });
  const line = ease((t - 2.1) / 0.8), lw = Math.min(wide, W * 0.86) * line;
  ctx.shadowBlur = 0; ctx.globalAlpha = 1; ctx.fillStyle = accent; ctx.fillRect(cx - lw / 2, y + size * 0.72, lw, Math.max(2, u * 0.006));
  if (s.tagline) { const p = ease((t - 2.5) / 0.9); ctx.globalAlpha = p; ctx.fillStyle = '#dbe7ff'; ctx.textAlign = 'center'; ctx.font = `700 ${u * 0.042}px ${FONT}`; const ascii = /^[\x20-\x7e]+$/.test(s.tagline); (ctx as any).letterSpacing = ascii ? `${(u * 0.008 * p).toFixed(1)}px` : '0px'; ctx.fillText(ascii ? s.tagline.toUpperCase() : s.tagline, cx, y + size * 1.3, W * 0.9); (ctx as any).letterSpacing = '0px'; }
  ctx.restore();
}

const ascii = (v: string) => /^[\x20-\x7e]+$/.test(v);
export const FX = ['none', 'gradient', 'particles', 'grid', 'waves', 'bokeh', 'rays', 'orbits'];
export const STYLES: [string, string][] = [['caption', 'Caption'], ['title', 'Cinematic title'], ['logo', 'Logo reveal'], ['logo3d', '3D-style logo'], ['showcase', 'Product card'], ['slide', 'Presentation slide'], ['lower-third', 'Lower third'], ['event', 'Framed event'], ['device', 'Phone frame'], ['visualizer', 'Audio visualizer']];
const hash = (i: number) => { const x = Math.sin(i * 127.1) * 43758.5453; return x - Math.floor(x); };

function background(ctx: CanvasRenderingContext2D, W: number, H: number, time: number, sc: any) {
  const kind = sc.fx ?? (sc.decor || sc.style === 'logo' ? 'orbits' : 'none'), accent = sc.accent || '#38bdf8', u = Math.min(W, H);
  if (kind === 'none') return;
  if (kind === 'orbits') return decor(ctx, W, H, time, accent);
  ctx.save();
  if (kind === 'gradient') {
    const a = time * 0.35, g = ctx.createLinearGradient(W / 2 - Math.cos(a) * W / 2, H / 2 - Math.sin(a) * H / 2, W / 2 + Math.cos(a) * W / 2, H / 2 + Math.sin(a) * H / 2);
    g.addColorStop(0, accent + '66'); g.addColorStop(0.55, accent + '00'); g.addColorStop(1, '#7c3aed55'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  } else {
    const glow = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, u * 0.8); glow.addColorStop(0, accent + '30'); glow.addColorStop(1, accent + '00'); ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  }
  ctx.fillStyle = accent; ctx.strokeStyle = accent;
  if (kind === 'particles') for (let i = 0; i < 90; i++) { const speed = 0.02 + hash(i + 3) * 0.07, y = ((hash(i + 1) - time * speed) % 1 + 1) % 1; ctx.globalAlpha = 0.2 + hash(i + 2) * 0.6; ctx.beginPath(); ctx.arc(hash(i) * W + Math.sin(time + i) * u * 0.01, y * H, u * (0.0015 + hash(i + 4) * 0.004), 0, 7); ctx.fill(); }
  if (kind === 'bokeh') for (let i = 0; i < 16; i++) { ctx.globalAlpha = 0.05 + hash(i + 2) * 0.12; ctx.beginPath(); ctx.arc(((hash(i) + time * 0.015 * (i % 2 ? 1 : -1)) % 1 + 1) % 1 * W, hash(i + 1) * H + Math.sin(time * 0.5 + i) * u * 0.03, u * (0.02 + hash(i + 4) * 0.08), 0, 7); ctx.fill(); }
  if (kind === 'grid') {
    const horizon = H * 0.56; ctx.lineWidth = Math.max(1, u * 0.002); ctx.globalAlpha = 0.45;
    for (let i = -12; i <= 12; i++) { ctx.beginPath(); ctx.moveTo(W / 2 + i * W * 0.02, horizon); ctx.lineTo(W / 2 + i * W * 0.17, H); ctx.stroke(); }
    for (let i = 0; i < 12; i++) { const z = ((i + time * 1.4) % 12) / 12; ctx.globalAlpha = 0.15 + z * 0.45; ctx.beginPath(); ctx.moveTo(0, horizon + z * z * (H - horizon)); ctx.lineTo(W, horizon + z * z * (H - horizon)); ctx.stroke(); }
  }
  if (kind === 'waves') for (let k = 0; k < 4; k++) { ctx.globalAlpha = 0.1 + k * 0.05; ctx.beginPath(); ctx.moveTo(0, H); for (let x = 0; x <= W + 20; x += 20) ctx.lineTo(x, H * (0.68 + k * 0.07) + Math.sin((x / W) * 7 + time * (1.2 + k * 0.3) + k) * u * 0.05); ctx.lineTo(W, H); ctx.fill(); }
  if (kind === 'rays') { ctx.translate(W / 2, H * 0.45); ctx.rotate(time * 0.08); ctx.globalAlpha = 0.07; const R = Math.hypot(W, H); for (let i = 0; i < 14; i++) { ctx.rotate(Math.PI / 7); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(R, -R * 0.07); ctx.lineTo(R, R * 0.07); ctx.fill(); } }
  ctx.restore();
}

type TextOpt = { align?: CanvasTextAlign; color?: string; weight?: number; alpha?: number; spacing?: number };
/** Wrapped, bidi-aware text; returns the height used. Letter spacing is applied to ASCII only so complex scripts keep shaping. */
function write(ctx: CanvasRenderingContext2D, str: string, x: number, y: number, size: number, max: number, o: TextOpt = {}) {
  if (!str) return 0;
  ctx.save(); ctx.globalAlpha *= o.alpha ?? 1; ctx.font = `${o.weight || 700} ${size}px ${FONT}`; ctx.textAlign = o.align || 'center'; ctx.textBaseline = 'middle'; ctx.direction = isRtl(str) ? 'rtl' : 'ltr';
  (ctx as any).letterSpacing = ascii(str) && o.spacing ? `${(size * o.spacing).toFixed(1)}px` : '0px';
  const lines = wrapText(ctx, str, max);
  ctx.fillStyle = o.color || '#fff'; ctx.shadowColor = '#000a'; ctx.shadowBlur = size * 0.25;
  lines.forEach((l, i) => ctx.fillText(l, x, y + i * size * 1.28, max));
  (ctx as any).letterSpacing = '0px'; ctx.restore();
  return lines.length * size * 1.28;
}
const rounded = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
function cover(ctx: CanvasRenderingContext2D, el: any, x: number, y: number, w: number, h: number, zoom = 1, shift = 0) {
  const iw = el.videoWidth || el.naturalWidth, ih = el.videoHeight || el.naturalHeight, k = Math.max(w / iw, h / ih) * zoom;
  ctx.drawImage(el, x + (w - iw * k) / 2 + shift, y + (h - ih * k) / 2, iw * k, ih * k);
}

function logo3d(ctx: CanvasRenderingContext2D, W: number, H: number, s: any, t: number, image: any) {
  const u = Math.min(W, H), accent = s.accent || '#67e8f9', R = u * 0.2, cx = W / 2, cy = H * 0.4;
  const intro = ease(t / 1.6), spin = (1 - intro) * Math.PI * 2.4 + Math.sin(t * 0.9) * 0.55, tilt = 0.22 * Math.sin(t * 0.6);
  // Perspective projection of an extruded hexagon.
  const project = (x: number, y: number, z: number) => { const xr = x * Math.cos(spin) + z * Math.sin(spin), zr = -x * Math.sin(spin) + z * Math.cos(spin), yr = y * Math.cos(tilt) - zr * Math.sin(tilt), zz = y * Math.sin(tilt) + zr * Math.cos(tilt), p = (u * 1.4) / (u * 1.4 + zz); return [cx + xr * p * intro, cy + yr * p * intro]; };
  const hex = (z: number, r = R) => Array.from({ length: 6 }, (_, i) => project(Math.cos((i / 6) * Math.PI * 2 - Math.PI / 2) * r, Math.sin((i / 6) * Math.PI * 2 - Math.PI / 2) * r, z));
  const path = (pts: number[][]) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
  ctx.save(); ctx.lineJoin = 'round';
  const depth = u * 0.05, facing = Math.cos(spin) >= 0 ? -1 : 1;
  for (let i = 0; i <= 10; i++) { const z = facing * depth * (i / 5 - 1) * -1; path(hex(z)); ctx.fillStyle = `rgba(30,41,90,${0.55 + i * 0.03})`; ctx.fill(); ctx.strokeStyle = accent + '40'; ctx.lineWidth = u * 0.003; ctx.stroke(); }
  const front = hex(facing * depth), g = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R); g.addColorStop(0, accent); g.addColorStop(1, '#6366f1');
  path(front); ctx.fillStyle = g; ctx.shadowColor = accent; ctx.shadowBlur = u * 0.06; ctx.fill(); ctx.shadowBlur = 0; ctx.lineWidth = u * 0.008; ctx.strokeStyle = '#ffffffcc'; ctx.stroke();
  const squash = Math.abs(Math.cos(spin));
  ctx.translate(cx, cy); ctx.scale(Math.max(0.05, squash) * intro, intro);
  if (image?.naturalWidth) { const k = (R * 1.1) / Math.max(image.naturalWidth, image.naturalHeight); ctx.drawImage(image, -image.naturalWidth * k / 2, -image.naturalHeight * k / 2, image.naturalWidth * k, image.naturalHeight * k); }
  else { ctx.font = `800 ${R * 0.95}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#04122b'; ctx.fillText(graphemes(s.caption || 'A')[0] || '', 0, R * 0.04); }
  ctx.restore();
  const p = ease((t - 1.3) / 0.9);
  write(ctx, s.caption, cx, H * 0.4 + u * 0.34 + (1 - p) * u * 0.05, u * 0.1, W * 0.86, { alpha: p });
  write(ctx, ascii(s.tagline || '') ? (s.tagline || '').toUpperCase() : s.tagline, cx, H * 0.4 + u * 0.45, u * 0.04, W * 0.9, { alpha: ease((t - 2.1) / 0.8), color: '#dbe7ff', spacing: 0.2 });
}

function layout(ctx: CanvasRenderingContext2D, W: number, H: number, s: any, t: number, el: any, levels: number[] | null, time: number) {
  const u = Math.min(W, H), accent = s.accent || '#38bdf8', a = ease(t / 0.7), b = ease((t - 0.35) / 0.7), tall = H > W;
  const main = u * 0.075, sub = u * 0.038, rise = (1 - a) * u * 0.05;
  const shown = s.anim === 'type' ? graphemes(s.caption || '').slice(0, Math.ceil(graphemes(s.caption || '').length * clamp(t / Math.min(2, s.duration * 0.7)))).join('') : s.caption;
  ctx.save();
  if (s.anim === 'pop' && s.style !== 'lower-third') { const k = Math.max(0.05, backOut(t / 0.6)); ctx.translate(W / 2, H / 2); ctx.scale(k, k); ctx.translate(-W / 2, -H / 2); }
  if (s.style === 'title') {
    const bar = H * 0.09; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, bar); ctx.fillRect(0, H - bar, W, bar);
    const h = write(ctx, shown, W / 2, H * 0.45 + rise, u * 0.085, W * 0.84, { alpha: a, spacing: 0.04 });
    ctx.globalAlpha = 1; ctx.fillStyle = accent; ctx.fillRect(W / 2 - (W * 0.16 * b), H * 0.45 + h - u * 0.02, W * 0.32 * b, u * 0.005);
    write(ctx, s.tagline, W / 2, H * 0.45 + h + u * 0.04, sub, W * 0.8, { alpha: b, color: accent, spacing: 0.18 });
    const sweep = (t / Math.max(1, s.duration)) * W * 1.6 - W * 0.3, g = ctx.createLinearGradient(sweep - u * 0.15, 0, sweep + u * 0.15, 0); g.addColorStop(0, '#ffffff00'); g.addColorStop(0.5, '#ffffff22'); g.addColorStop(1, '#ffffff00'); ctx.fillStyle = g; ctx.fillRect(sweep - u * 0.15, bar, u * 0.3, H - bar * 2);
  } else if (s.style === 'slide') {
    const x = W * 0.09; ctx.fillStyle = accent; ctx.fillRect(x, H * 0.28, u * 0.012, H * 0.34 * a);
    const h = write(ctx, shown, x + u * 0.06, H * 0.33 + rise, u * 0.07, W * 0.76, { align: 'left', alpha: a });
    write(ctx, s.tagline, x + u * 0.06, H * 0.33 + h + u * 0.035, u * 0.042, W * 0.76, { align: 'left', alpha: b, color: '#cbd8f5', weight: 500 });
    if (el) { ctx.save(); ctx.globalAlpha = b; const w = W * 0.38, hh = H * 0.24, xx = W * 0.55, yy = tall ? H * 0.66 : H * 0.62; rounded(ctx, xx, yy, w, hh, u * 0.02); ctx.clip(); cover(ctx, el, xx, yy, w, hh); ctx.restore(); }
  } else if (s.style === 'lower-third') {
    const y = H * (tall ? 0.66 : 0.63), x = W * 0.06, slide = (1 - a) * -W;
    ctx.fillStyle = accent; ctx.fillRect(x + slide, y - u * 0.085, u * 0.2, u * 0.022);
    ctx.fillStyle = 'rgba(3,7,18,.82)'; ctx.fillRect(x + slide, y - u * 0.055, W * 0.88, u * 0.19); ctx.fillStyle = accent; ctx.fillRect(x + slide, y - u * 0.055, u * 0.012, u * 0.19);
    ctx.save(); ctx.translate(slide, 0); write(ctx, shown, x + u * 0.05, y, u * 0.055, W * 0.8, { align: 'left' }); write(ctx, s.tagline, x + u * 0.05, y + u * 0.082, sub, W * 0.8, { align: 'left', color: accent, alpha: b }); ctx.restore();
  } else if (s.style === 'showcase') {
    const w = W * (tall ? 0.78 : 0.5), h = H * (tall ? 0.46 : 0.56), x = (W - w) / 2, y = H * 0.09 + Math.sin(time * 1.6) * u * 0.012 + rise;
    ctx.globalAlpha = a; ctx.shadowColor = accent; ctx.shadowBlur = u * 0.06; rounded(ctx, x, y, w, h, u * 0.03); ctx.fillStyle = '#ffffff14'; ctx.fill(); ctx.shadowBlur = 0;
    ctx.save(); rounded(ctx, x, y, w, h, u * 0.03); ctx.clip();
    if (el) cover(ctx, el, x, y, w, h, 1 + 0.08 * clamp(t / s.duration));
    else write(ctx, 'Add your product image', W / 2, y + h / 2, sub, w * 0.8, { color: '#ffffff99' });
    ctx.restore(); ctx.strokeStyle = accent + '88'; ctx.lineWidth = u * 0.004; rounded(ctx, x, y, w, h, u * 0.03); ctx.stroke(); ctx.globalAlpha = 1;
    const hh = write(ctx, shown, W / 2, H * (tall ? 0.64 : 0.73), u * 0.058, W * 0.84, { alpha: b });
    write(ctx, s.tagline, W / 2, H * (tall ? 0.64 : 0.73) + hh, sub, W * 0.8, { alpha: b, color: accent });
  } else if (s.style === 'device') {
    const h = H * (tall ? 0.56 : 0.78), w = h * 0.5, x = tall ? (W - w) / 2 : W * 0.1, y = (tall ? H * 0.08 : (H - h) / 2) + (1 - a) * H * 0.2;
    rounded(ctx, x, y, w, h, w * 0.14); ctx.fillStyle = '#05070d'; ctx.fill(); ctx.lineWidth = w * 0.02; ctx.strokeStyle = accent; ctx.stroke();
    ctx.save(); rounded(ctx, x + w * 0.05, y + w * 0.05, w * 0.9, h - w * 0.1, w * 0.1); ctx.clip();
    if (el) cover(ctx, el, x + w * 0.05, y + w * 0.05, w * 0.9, h - w * 0.1);
    else { const g = ctx.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, accent + '55'); g.addColorStop(1, '#6366f155'); ctx.fillStyle = g; ctx.fillRect(x, y, w, h); write(ctx, 'Add a screenshot', x + w / 2, y + h / 2, w * 0.08, w * 0.8); }
    ctx.restore(); ctx.fillStyle = '#05070d'; rounded(ctx, x + w * 0.33, y + w * 0.08, w * 0.34, w * 0.07, w * 0.035); ctx.fill();
    const tx = tall ? W / 2 : W * 0.66, ty = tall ? H * 0.72 : H * 0.42, mw = tall ? W * 0.86 : W * 0.52;
    const hh = write(ctx, shown, tx, ty, u * 0.062, mw, { alpha: b }); write(ctx, s.tagline, tx, ty + hh, sub, mw, { alpha: b, color: accent });
  } else if (s.style === 'event') {
    const m = u * 0.07; ctx.strokeStyle = accent; ctx.lineWidth = u * 0.006; ctx.strokeRect(m, m, (W - 2 * m) * a, H - 2 * m); ctx.lineWidth = u * 0.002; ctx.strokeRect(m * 1.3, m * 1.3, W - 2.6 * m, (H - 2.6 * m) * a);
    const h = write(ctx, shown, W / 2, H * 0.42 + rise, main, W * 0.74, { alpha: a });
    write(ctx, s.tagline, W / 2, H * 0.42 + h + u * 0.05, sub, W * 0.74, { alpha: b, color: accent, spacing: 0.1 });
  } else if (s.style === 'visualizer') {
    const n = 32, w = W * 0.84, step = w / n, base = H * 0.72;
    for (let i = 0; i < n; i++) { const v = levels?.[i] ?? 0, h = Math.max(u * 0.008, v * H * 0.42), x = W * 0.08 + i * step; const g = ctx.createLinearGradient(0, base - h, 0, base); g.addColorStop(0, '#ffffff'); g.addColorStop(1, accent); ctx.fillStyle = g; rounded(ctx, x + step * 0.15, base - h, step * 0.7, h, step * 0.25); ctx.fill(); ctx.globalAlpha = 0.18; ctx.fillRect(x + step * 0.15, base + u * 0.01, step * 0.7, h * 0.4); ctx.globalAlpha = 1; }
    write(ctx, s.caption, W / 2, H * 0.17, main, W * 0.84, { alpha: a }); write(ctx, levels ? s.tagline : 'Add audio to drive the bars', W / 2, H * 0.17 + main * 1.4, sub, W * 0.84, { alpha: b, color: accent });
  }
  ctx.restore();
}

/** 32 frequency bands at 30 Hz from the decoded mix (Goertzel). Drives the visualizer. */
export function bands(buffer: AudioBuffer): number[][] {
  const data = buffer.getChannelData(0), rate = buffer.sampleRate, N = 1024, out: number[][] = [];
  const freqs = Array.from({ length: 32 }, (_, i) => 60 * Math.pow(8000 / 60, i / 31));
  for (let f = 0; f < Math.ceil((data.length / rate) * 30); f++) {
    const at = Math.floor((f / 30) * rate);
    out.push(freqs.map((hz) => {
      const c = 2 * Math.cos((2 * Math.PI * hz) / rate); let a = 0, b = 0;
      for (let n = 0; n < N; n++) { const v = (data[at + n] || 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * n) / (N - 1))) + c * a - b; b = a; a = v; }
      return clamp(Math.pow(Math.sqrt(Math.max(0, a * a + b * b - c * a * b)) / (N / 4), 0.5) * 1.4);
    }));
  }
  return out;
}

export function frame(ctx: CanvasRenderingContext2D, doc: any, t: number, images: any, videos: any, draft: boolean, levels?: number[][] | null) {
  const [W, H] = SIZES[doc.aspect];
  let start = 0, i = 0;
  while (i < doc.scenes.length - 1 && t >= start + doc.scenes[i].duration) start += doc.scenes[i++].duration;
  const s = doc.scenes[i]; if (!s) return;
  const local = t - start, p = Math.min(1, local / s.duration), inT = Math.min(1, local / 0.5);
  const paint = (sc: any, prog: number, time: number) => {
    ctx.fillStyle = sc.color; ctx.fillRect(0, 0, W, H);
    const el = ['logo', 'logo3d', 'showcase', 'device', 'slide'].includes(sc.style) ? null : videos[sc.assetId] || images[sc.assetId];
    const iw = el?.videoWidth || el?.naturalWidth, ih = el?.videoHeight || el?.naturalHeight;
    if (iw) {
      const z = sc.motion === 'zoom-in' ? 1 + 0.12 * prog : sc.motion === 'zoom-out' ? 1.12 - 0.12 * prog : sc.motion === 'pan' ? 1.12 : 1;
      cover(ctx, el, 0, 0, W, H, z, sc.motion === 'pan' ? (prog - 0.5) * W * 0.08 : 0);
      if (sc.style && !['caption', 'logo'].includes(sc.style)) { ctx.fillStyle = 'rgba(2,6,16,.45)'; ctx.fillRect(0, 0, W, H); }
    } else {
      // Camera motion also applies to generated backgrounds.
      const z = sc.fx && sc.motion === 'zoom-in' ? 1 + 0.08 * prog : sc.fx && sc.motion === 'zoom-out' ? 1.08 - 0.08 * prog : 1.0;
      ctx.save(); ctx.translate(W / 2 + (sc.fx && sc.motion === 'pan' ? (0.5 - prog) * W * 0.06 : 0), H / 2); ctx.scale(z, z); ctx.translate(-W / 2, -H / 2); background(ctx, W, H, time, sc); ctx.restore();
    }
  };
  ctx.save();
  if (inT < 1 && s.transition !== 'cut' && i > 0) {
    paint(doc.scenes[i - 1], 1, start);
    if (s.transition === 'fade') ctx.globalAlpha = inT;
    if (s.transition === 'slide') ctx.translate((1 - inT) * W, 0);
    if (s.transition === 'zoom') { ctx.globalAlpha = inT; ctx.translate(W / 2, H / 2); ctx.scale(0.7 + 0.3 * inT, 0.7 + 0.3 * inT); ctx.translate(-W / 2, -H / 2); }
  }
  paint(s, p, t); ctx.restore();
  const text = (str: string, y: number, size: number, alpha = 1, box = false, scale = 1) => {
    if (!str) return;
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(W / 2, y); ctx.scale(scale, scale); ctx.font = `700 ${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.direction = isRtl(str) ? 'rtl' : 'ltr';
    const lines = wrapText(ctx, str, W * 0.86);
    lines.forEach((l, n) => { const yy = (n - (lines.length - 1) / 2) * size * 1.25; if (box) { const w = ctx.measureText(l).width + size; ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(-w / 2, yy - size * 0.65, w, size * 1.3); } ctx.fillStyle = '#fff'; ctx.shadowColor = '#000a'; ctx.shadowBlur = 12; ctx.fillText(l, 0, yy); });
    ctx.restore();
  };
  if (s.style === 'logo') logo(ctx, W, H, s, local, images[s.assetId]);
  else if (s.style === 'logo3d') logo3d(ctx, W, H, s, local, images[s.assetId]);
  else if (s.style && s.style !== 'caption') layout(ctx, W, H, s, local, videos[s.assetId] || (images[s.assetId]?.naturalWidth ? images[s.assetId] : null), levels?.[Math.floor(t * 30)] || null, t);
  else if (s.anim === 'type') { const g = graphemes(s.caption || ''); text(g.slice(0, Math.ceil(g.length * clamp(local / Math.min(2, s.duration * 0.7)))).join(''), H * 0.5, W * 0.055); }
  else if (s.anim === 'pop') text(s.caption, H * 0.5, W * 0.055, clamp(local / 0.2), false, Math.max(0.05, backOut(local / 0.6)));
  else text(s.caption, H * 0.5 + (1 - Math.min(1, local / 0.7)) * H * 0.04, W * 0.055, Math.min(1, local / 0.5));
  if ((!s.style || s.style === 'caption') && s.tagline) write(ctx, s.tagline, W / 2, H * 0.64, W * 0.03, W * 0.8, { alpha: ease((local - 0.4) / 0.7), color: s.accent });
  if (i === 0) text(doc.intro, H * 0.12, W * 0.038, Math.min(1, local / 0.6));
  if (i === doc.scenes.length - 1) text(doc.outro, H * (s.style === 'logo' ? 0.94 : 0.73), W * 0.034);
  const sub = doc.subtitles.find((x: any) => t >= x.start && t < x.end);
  if (sub) text(sub.text, H * 0.88, W * 0.033, 1, true);
  if (draft) { ctx.save(); ctx.font = `800 ${W / 18}px sans-serif`; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.translate(W / 2, H / 2); ctx.rotate(-0.4); ctx.fillText('DRAFT — NOT APPROVED', 0, -H / 4); ctx.fillText('DRAFT — NOT APPROVED', 0, H / 4); ctx.restore(); }
}

export type Format = 'webm' | 'mp4';
export const FPS = 30;
const fpsOf = (d: any) => (d.fps === 24 ? 24 : FPS);
const VIDEO: Record<Format, ('vp8' | 'vp9' | 'avc')[]> = { webm: ['vp8', 'vp9'], mp4: ['avc'] };
const AUDIO = { webm: 'opus', mp4: 'aac' } as const;

async function videoCodec(format: Format, [width, height]: [number, number]) {
  if (typeof VideoEncoder === 'undefined') return null;
  for (const c of VIDEO[format]) if (await canEncodeVideo(c, { width, height })) return c;
  return null;
}
export const supports = async (format: Format, size: [number, number] = SIZES['16:9'], audio = false) => !!(await videoCodec(format, size)) && (!audio || (await canEncodeAudio(AUDIO[format])));

const abortError = () => new DOMException('Render cancelled', 'AbortError');
const once = (el: EventTarget, ok: string, what: string, signal: AbortSignal) => new Promise<void>((res, rej) => {
  const done = (err?: Error) => { clearTimeout(timer); el.removeEventListener(ok, good); el.removeEventListener('error', bad); signal.removeEventListener('abort', stop); err ? rej(err) : res(); };
  const good = () => done(), bad = () => done(new Error(`Could not load ${what}`)), stop = () => done(abortError());
  const timer = setTimeout(() => done(new Error(`Timed out loading ${what}`)), 20000);
  el.addEventListener(ok, good); el.addEventListener('error', bad); signal.addEventListener('abort', stop);
});

export async function mixAudio(doc: any, find: (id: string) => any, len: number) {
  const ctx = new OfflineAudioContext(2, Math.ceil(len * 48000), 48000);
  for (const tr of doc.audio) {
    if (tr.start >= len) continue;
    const res = await fetch(media(find(tr.assetId)));
    if (!res.ok) throw new Error('Could not load an audio track');
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = await ctx.decodeAudioData(await res.arrayBuffer()).catch(() => { throw new Error('An audio track could not be decoded'); });
    gain.gain.value = tr.volume; src.connect(gain).connect(ctx.destination); src.start(Math.max(0, tr.start));
  }
  return ctx.startRendering();
}

/** Frame-by-frame local encode (WebCodecs): every frame gets an exact timestamp, so slow hardware takes longer but drops nothing. */
export async function renderVideo(doc: any, assets: any[], format: Format, signal: AbortSignal, onProgress: (pct: number) => void): Promise<{ blob: Blob; ext: Format; mime: string; seconds: number }> {
  if (typeof VideoEncoder === 'undefined') throw new Error('This browser cannot encode video. Use a current Chrome, Edge or Firefox over HTTPS or localhost.');
  const size = outSize(doc), fps = fpsOf(doc);
  const codec = await videoCodec(format, size);
  if (!codec) throw new Error(`This browser cannot encode ${format.toUpperCase()} at this size.${format === 'mp4' ? ' Choose WebM.' : ''}`);
  const hasAudio = doc.audio.length > 0;
  if (hasAudio && !(await canEncodeAudio(AUDIO[format]))) throw new Error(`This browser cannot encode audio for ${format.toUpperCase()}.`);
  const len = total(doc), images: any = {}, videos: any = {};
  if (!(len > 0 && len <= 180)) throw new Error('Video length must be between 0 and 180 seconds.');
  const find = (id: string) => { const a = assets.find((x) => x.id === id); if (!a) throw new Error('A scene or audio track refers to a missing asset.'); return a; };
  await loadFonts(doc);
  for (const id of new Set<string>(doc.scenes.map((s: any) => s.assetId).filter(Boolean))) {
    const a = find(id);
    if (a.mime.startsWith('video')) { const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; const p = once(v, 'loadeddata', a.name, signal); v.src = media(a); await p; videos[id] = v; }
    else { const i = new Image(); const p = once(i, 'load', a.name, signal); i.src = media(a); await p; images[id] = i; }
  }
  const canvas = document.createElement('canvas'); [canvas.width, canvas.height] = size;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(size[0] / SIZES[doc.aspect][0], 0, 0, size[1] / SIZES[doc.aspect][1], 0, 0);
  const output = new Output({ format: format === 'mp4' ? new Mp4OutputFormat() : new WebMOutputFormat(), target: new BufferTarget() });
  // Keep long videos under the 60 MB export limit.
  const video = new CanvasSource(canvas, { codec, bitrate: Math.min(size[1] * size[0] > 1_500_000 ? 9_000_000 : 5_000_000, Math.floor((42 * 8 * 1024 * 1024) / len)), keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: fps });
  const audio = hasAudio ? new AudioBufferSource({ codec: AUDIO[format], bitrate: 128000 }) : null;
  if (audio) output.addAudioTrack(audio);
  try {
    if (signal.aborted) throw abortError();
    await output.start();
    let levels: number[][] | null = null;
    if (audio) { const mix = await mixAudio(doc, find, len); if (doc.scenes.some((x: any) => x.style === 'visualizer')) levels = bands(mix); await audio.add(mix); audio.close(); }
    const count = Math.round(len * fps);
    for (let n = 0; n < count; n++) {
      if (signal.aborted) throw abortError();
      const time = n / fps;
      let start = 0, i = 0;
      while (i < doc.scenes.length - 1 && time >= start + doc.scenes[i].duration) start += doc.scenes[i++].duration;
      const v = videos[doc.scenes[i].assetId];
      if (v) {
        const at = Math.min(time - start, Math.max(0, (Number.isFinite(v.duration) ? v.duration : time - start) - 0.05));
        if (Math.abs(v.currentTime - at) > 0.001) { const p = once(v, 'seeked', 'footage frame', signal); v.currentTime = at; await p; }
      }
      frame(ctx, doc, time, images, videos, false, levels);
      await video.add(time, 1 / fps);
      if (n % 5 === 0) { onProgress(Math.min(99, Math.round((n / count) * 100))); await new Promise((r) => setTimeout(r)); }
    }
    await output.finalize();
    const buffer = (output.target as BufferTarget).buffer;
    if (!buffer || buffer.byteLength < 1000) throw new Error('The encoder produced no video data.');
    onProgress(100);
    return { blob: new Blob([buffer], { type: `video/${format}` }), ext: format, mime: `video/${format} (${codec === 'avc' ? 'H.264' : codec.toUpperCase()}${hasAudio ? ' + ' + AUDIO[format] : ''}, ${fps} fps)`, seconds: len };
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  }
}
