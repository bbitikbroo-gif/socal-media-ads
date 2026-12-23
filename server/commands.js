// Deterministic command parser (English + Bangla). Pure functions, no network, no AI.
import { TEMPLATES, KEYWORDS, template as findTemplate } from './templates.js';
export const SLASH = ['video', 'animate', 'logo', 'reels', 'storyboard', 'render', 'export', 'free-status', 'help', ...TEMPLATES.map((t) => t.id).filter((id) => id !== 'reels')];
export const HELP = `Templates: /cinematic /logo3d /product /corporate /reels /shorts /tech /sports /motion /news /music /education /event /app /gaming — e.g. /cinematic ARe Technology 15s vertical
Options: 720p|1080p · 24fps|30fps · subtitles · zoom in|zoom out|pan · fade|slide|cut
Commands: /logo ARe Technology 6s · /video "Line one" "Line two" 10s 16:9 · /reels "Hook" "Offer" 15s · /animate asset:photo 6s zoom in · /storyboard 30s · /render · /export · /free-status
বাংলা: "৬ সেকেন্ডের ARe টেকনোলজি লোগো অ্যানিমেশন বানাও" · "ভিডিওটা রেন্ডার করো" · "ডাউনলোড করো"
Put exact on-screen text in "quotes".`;

const bnDigits = (s) => s.replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d));
const TRANSITIONS = [['fade', /\bfade\b|ফেড/i], ['slide', /\bslide\b|স্লাইড/i], ['cut', /\bcut transition\b|\btransition=cut\b|কাট ট্রানজিশন/i], ['zoom', /\bzoom transition\b|\btransition=zoom\b|জুম ট্রানজিশন/i]];
const MOTIONS = [['zoom-out', /\bzoom(ing)?[- ]out\b|জুম আউট/i], ['zoom-in', /\bzoom(ing)?[- ]in\b|জুম ইন/i], ['pan', /\bpan(ning)?\b|প্যান/i]];
const COLORS = [['blue', /\bblue\b|নীল/i], ['black', /\bblack\b|কালো/i], ['green', /\bgreen\b|সবুজ/i], ['red', /\bred\b|লাল/i], ['purple', /\b(purple|violet)\b|বেগুনি/i]];
export const PALETTE = { blue: ['#0b1233', '#38bdf8'], black: ['#050507', '#e2e8f0'], green: ['#04211a', '#34d399'], red: ['#2a0a10', '#fb7185'], purple: ['#1b0c33', '#c084fc'] };
const ANIMS = [['type', /\btypewriter\b|টাইপরাইটার/i], ['pop', /\bpop\b|পপ/i]];
const STOP = new Set(('please make create generate build design prepare render export download need want me my a an the of for about with in on and then it this video videos animation animated animate logo reel reels short shorts storyboard motion graphic graphics second seconds sec secs minute minutes portrait vertical landscape horizontal square youtube tiktok instagram story fade slide zoom cut transition pan zooming out blue black green red purple violet color colour background typewriter pop style ' +
  'দয়া দয়া করে বানাও বানান বানিয়ে বানিয়ে দাও দিন তৈরি করো করুন কর করে চাই আমার জন্য একটি একটা ভিডিও ভিডিওটা অ্যানিমেশন এনিমেশন অ্যানিমেট লোগো রিল রিলস স্টোরিবোর্ড সেকেন্ড সেকেন্ডের মিনিট মিনিটের এর নিয়ে নিয়ে সহ দিয়ে দিয়ে রেন্ডার এক্সপোর্ট ডাউনলোড ভার্টিক্যাল লম্বা আড়াআড়ি আড়াআড়ি বর্গাকার ফেড স্লাইড জুম ইন আউট প্যান ট্রানজিশন নীল কালো সবুজ লাল বেগুনি রঙের রং এবং তারপর').normalize('NFC').split(' '));
const OPTION_TAIL = /^(fade|slide|cut|zoom|in|out|pan|blue|black|green|red|purple|violet|portrait|vertical|landscape|square|typewriter|pop|and|then|render|export|download)$/i;

export function parseCommand(input) {
  const raw = bnDigits(String(input || '').normalize('NFC').trim());
  if (!raw) return { error: 'Type a command. ' + HELP };
  if (raw.length > 600) return { error: 'Command is too long (600 characters maximum).' };
  const slash = raw.match(/^\/([a-z0-9-]+)(?=\s|$)/i)?.[1]?.toLowerCase();
  if (raw.startsWith('/') && !SLASH.includes(slash)) return { error: `Unknown command. ${HELP}` };

  const texts = [...raw.matchAll(/["“”«»]([^"“”«»]{1,200})["“”«»]/g)].map((m) => m[1].trim()).filter(Boolean);
  let rest = raw.replace(/["“”«»][^"“”«»]{0,200}["“”«»]/g, ' ').replace(/^\/[a-z0-9-]+/i, ' ');
  const assetName = rest.match(/asset:(\S+)/i)?.[1] || null;
  rest = rest.replace(/asset:\S+/gi, ' ');

  if (/\bpublish\b|\bpost (it|this|to|on)\b|\bboost (it|this|the)\b|পোস্ট কর|প্রকাশ কর|পাবলিশ/i.test(rest)) return { error: 'TITAN X does not publish or boost content. It creates files for you to review and post yourself.' };
  if (/\b(buy|purchase) (more )?credits?\b|\bupgrade (my |the )?plan\b|\bbypass (the )?limits?\b|ক্রেডিট কিন/i.test(rest)) return { error: 'FREE ONLY: no purchases, billing changes or limit workarounds.' };

  if (slash === 'free-status') return { intent: 'free-status' };
  if (slash === 'help') return { intent: 'help' };
  if (slash === 'render' || slash === 'export') return { intent: slash };

  const fps = Number(rest.match(/\b(24|30)\s*-?\s*fps\b/i)?.[1]) || null;
  const res = Number(rest.match(/\b(720|1080)\s*p\b|\bfull ?hd\b/i)?.[0].match(/720|1080/)?.[0]) || (/\bfull ?hd\b/i.test(rest) ? 1080 : null);
  const subtitles = /\b(subtitles?|captions?)\b|সাবটাইটেল/i.test(rest);
  rest = rest.replace(/\b(24|30)\s*-?\s*fps\b|\b(720|1080)\s*p\b|\bfull ?hd\b|\b(with )?(subtitles?|captions?)\b|সাবটাইটেল(সহ)?/gi, ' ');
  const themed = slash ? null : KEYWORDS.find(([, re]) => re.test(rest));

  const has = {
    storyboard: /storyboard|স্টোরিবোর্ড/i.test(rest), logo: /\blogo\b|লোগো/i.test(rest), reels: /\breels?\b|\bshorts\b|রিল/i.test(rest),
    animate: /\banimate\b|অ্যানিমেট(?!শন)|এনিমেট(?!শন)/i.test(rest), video: /\bvideos?\b|\banimation\b|\bmotion\b|ভিডিও|অ্যানিমেশন|এনিমেশন/i.test(rest),
  };
  const plainTemplate = ['storyboard', 'logo', 'reels', 'animate', 'video'].find((k) => has[k]);
  // A library template wins over the generic kinds, except an explicit storyboard or plain 2D logo request.
  const library = themed && !has.storyboard && (!has.logo || themed[0] === 'logo3d' || themed[0] === 'gaming') ? themed[0] : null;
  const dur = rest.match(/(\d+(?:\.\d+)?)\s*-?\s*(seconds?|secs?|s(?![a-z])|সেকেন্ডের|সেকেন্ড|minutes?|mins?|মিনিটের|মিনিট)/i);
  const createVerb = /\b(make|create|generate|build|animate|design|prepare|need|want)\b|বানা|বানিয়ে|বানিয়ে|তৈরি|চাই/i.test(rest);
  const wantExport = /\b(and|then)\s+(export|download)\b|এক্সপোর্ট|ডাউনলোড/i.test(rest);
  const wantRender = /\b(and|then)\s+render\b|রেন্ডার/i.test(rest);

  let template = slash;
  if (!slash) {
    if (library && (createVerb || dur || has.video)) template = library;
    else if (plainTemplate && (createVerb || dur)) template = plainTemplate;
    else if (/^\s*(please\s+)?(export|download)\b/i.test(rest) || /এক্সপোর্ট|ডাউনলোড/.test(rest)) return { intent: 'export' };
    else if (/^\s*(please\s+)?render\b/i.test(rest) || /রেন্ডার/.test(rest)) return { intent: 'render' };
    else if (/free[- ]?status|is (it|this) free|what does it cost|ফ্রি স্ট্যাটাস|খরচ কত/i.test(rest)) return { intent: 'free-status' };
    else return { error: 'I did not understand that. ' + HELP };
  }

  let duration = findTemplate(template)?.duration || { logo: 6, animate: 6, video: 10, storyboard: 15 }[template];
  if (dur) duration = Number(dur[1]) * (/^(m|মি)/i.test(dur[2]) ? 60 : 1);
  if (!(duration >= 3 && duration <= 120)) return { error: 'Duration must be between 3 and 120 seconds.' };

  let aspect = findTemplate(template)?.aspect || (has.reels ? '9:16' : '16:9');
  if (/9\s*[:x×]\s*16|\bportrait\b|\bvertical\b|\btiktok\b|ভার্টিক্যাল|লম্বা/i.test(rest)) aspect = '9:16';
  else if (/16\s*[:x×]\s*9|\blandscape\b|\bhorizontal\b|আড়াআড়ি|আড়াআড়ি/i.test(rest)) aspect = '16:9';
  else if (/1\s*[:x×]\s*1\b|\bsquare\b|বর্গ/i.test(rest)) aspect = '1:1';
  const first = (list) => list.find(([, re]) => re.test(rest))?.[0] || null;

  let body = rest;
  if (themed && themed[0] === template) body = body.replace(new RegExp(themed[1].source, 'gi'), ' ');
  let words = body
    .replace(dur?.[0] || /(?!)/, ' ')
    .replace(/(9\s*[:x×]\s*16|16\s*[:x×]\s*9|1\s*[:x×]\s*1)/g, ' ')
    .replace(/(--\w+|\b(color|transition|motion|style)=\S+)/gi, ' ')
    .split(/\s+/).filter(Boolean);
  if (slash) { while (words.length && OPTION_TAIL.test(words.at(-1))) words.pop(); }
  else words = words.map((w) => w.replace(/^[,.!?;:।-]+|[,.!?;:।-]+$/g, '')).filter((w) => w && !STOP.has(w.toLowerCase()));
  const subject = texts.length ? '' : words.join(' ').replace(/^[-,:;\s]+|[-,:;\s]+$/g, '').slice(0, 160);

  return {
    intent: 'create', template, duration, aspect, texts, subject, assetName,
    transition: first(TRANSITIONS), motion: first(MOTIONS), color: first(COLORS), anim: first(ANIMS),
    then: wantExport ? 'export' : wantRender ? 'render' : null, fps, res, subtitles,
    lang: /[\u0980-\u09FF]/.test(raw) ? 'bn' : 'en',
  };
}

function splitBrand(plan) {
  let brand = plan.texts[0] || plan.subject, tagline = plan.texts[1] || '';
  const parts = brand.split(/\s+/);
  if (!tagline && parts.length > 1 && /^(technology|technologies|tech|studio|labs?|টেকনোলজি|প্রযুক্তি)$/i.test(parts.at(-1))) { tagline = parts.pop(); brand = parts.join(' '); }
  return [brand, tagline];
}

/** Human-readable concept and script derived from the timeline. Template-based, not AI-written. */
export function conceptFor(plan, doc) {
  const lib = findTemplate(plan.template);
  let at = 0;
  const script = doc.scenes.map((s) => { const row = { at: +at.toFixed(2), seconds: s.duration, title: s.title, onScreen: [s.caption, s.tagline].filter(Boolean).join(' — '), narration: s.voiceover, look: `${s.style} · ${s.fx} · ${s.motion} · ${s.transition}` }; at += s.duration; return row; });
  return { title: lib?.name || plan.template, summary: `${lib?.description || 'Titled scenes'}. ${plan.duration}s, ${plan.aspect}, ${doc.res}p at ${doc.fps} fps.`, source: 'Built from a local template and your words. Not AI-written; check every line.', script };
}

/** Turn a parsed plan into an editable timeline. Only uses text the user or project supplied. */
export function buildDoc(plan, { assets = [], copy = {}, brief = '' } = {}, rid = () => Math.random().toString(36).slice(2, 9)) {
  const [color, accent] = PALETTE[plan.color || 'blue'];
  const base = { caption: '', title: 'Scene', voiceover: '', assetId: '', color, accent, decor: true, anim: plan.anim || 'rise', transition: plan.transition || 'fade', motion: plan.motion || 'zoom-in' };
  let beats;
  const lib = findTemplate(plan.template);
  if (lib) {
    const bn = plan.lang === 'bn';
    let name = plan.texts.length === 1 ? plan.texts[0] : plan.subject, tagline = '';
    if (lib.logo) { [name, tagline] = splitBrand(plan); if (!name && !assets.length) return { error: `Give the brand name, e.g. /${lib.id} ARe Technology 6s` }; }
    const own = lib.id === 'gaming' ? 1 : 2; // templates without a name slot treat even one quoted text as script
    const given = plan.lines?.length ? plan.lines : plan.texts.length >= own && !lib.logo ? plan.texts : null;
    const needsName = lib.beats.some((x) => x.en.includes('{name}'));
    if (!given && !name && needsName) return { error: `Give a name or "quoted" lines, e.g. /${lib.id} ARe Technology` };
    const fill = (v) => v.replace('{name}', name || '');
    const look = { color: plan.color ? PALETTE[plan.color][0] : lib.color, accent: plan.color ? PALETTE[plan.color][1] : lib.accent };
    let source = given
      ? given.map((line, i) => ({ ...lib.beats[Math.min(i, lib.beats.length - 1)], title: `Scene ${i + 1}`, w: 1, line, second: '' }))
      : lib.beats.map((x) => ({ ...x, line: fill(bn ? x.bn : x.en), second: fill(bn ? x.bn2 : x.en2) }));
    // Awareness videos always keep the help and age-limit scenes, whatever the user writes.
    if (given && lib.id === 'gaming') source = [...source, ...lib.beats.slice(-2).map((x) => ({ ...x, line: bn ? x.bn : x.en, second: bn ? x.bn2 : x.en2 }))];
    const max = Math.floor(plan.duration / 1.5);
    if (source.length > max) { if (given) return { error: 'Too many lines for that duration (about 1.5 seconds each).' }; source = [...source.slice(0, Math.max(0, max - 1)), source.at(-1)]; }
    beats = source.map((x, i) => ({
      ...look, ...x.look, title: x.title, w: x.w, caption: x.line, tagline: lib.logo ? tagline : x.second, voiceover: [x.line, x.second].filter(Boolean).join('. '),
      assetId: assets.length ? assets[i % assets.length].id : '',
      ...(plan.transition ? { transition: plan.transition } : {}), ...(plan.motion ? { motion: plan.motion } : {}), ...(plan.anim ? { anim: plan.anim } : {}),
    }));
    // More images than scenes: add image scenes so every upload appears.
    for (let i = beats.length; i < Math.min(assets.length, max); i++) beats.push({ ...beats.at(-1), title: `Image ${i + 1}`, caption: '', tagline: '', voiceover: '', assetId: assets[i].id });
  } else if (plan.template === 'logo') {
    let brand = plan.texts[0] || plan.subject, tagline = plan.texts[1] || '';
    const parts = brand.split(/\s+/);
    if (!tagline && parts.length > 1 && /^(technology|technologies|tech|studio|labs?|টেকনোলজি|প্রযুক্তি)$/i.test(parts.at(-1))) { tagline = parts.pop(); brand = parts.join(' '); }
    if (!brand && !assets.length) return { error: 'Give the brand name, e.g. /logo ARe Technology 6s' };
    beats = [{ title: 'Logo reveal', style: 'logo', caption: brand, tagline, assetId: assets[0]?.id || '', transition: 'cut', motion: 'none' }];
  } else if (plan.template === 'animate') {
    if (!assets.length) return { error: '/animate needs an uploaded image or video: select it below the command box or write asset:filename.' };
    const lines = plan.texts.length ? plan.texts : [plan.subject];
    beats = assets.map((a, i) => ({ title: `Animate ${i + 1}`, assetId: a.id, caption: lines[i] || '' }));
  } else {
    let lines = plan.texts.length ? plan.texts : plan.subject ? plan.subject.split('|').map((s) => s.trim()).filter(Boolean) : [];
    if (plan.template === 'storyboard') {
      if (!lines.length) lines = [copy.headline, brief, copy.body, copy.cta, copy.disclosure].filter(Boolean).map((s) => String(s).slice(0, 140));
      else if (lines.length === 1) lines = [lines[0], '', lines[0]];
    }
    if (!lines.length && !assets.length) return { error: 'Add the on-screen text in "quotes" (or select an asset).' };
    const n = Math.max(lines.length, assets.length);
    const names = plan.template === 'storyboard' ? ['Opening', 'Detail', 'Offer', 'Action', 'Disclosure'] : [];
    beats = Array.from({ length: n }, (_, i) => ({ title: names[i] || `Scene ${i + 1}`, caption: lines[i] || '', voiceover: plan.template === 'storyboard' ? lines[i] || '' : '', assetId: assets[i]?.id || '' }));
  }
  if (beats.length > plan.duration) return { error: 'Too many scenes for that duration (at least 1 second each).' };
  const sum = beats.reduce((n, x) => n + (x.w || 1), 0);
  let used = 0;
  const scenes = beats.map(({ w = 1, ...beat }, i) => {
    const duration = i === beats.length - 1 ? +(plan.duration - used).toFixed(2) : Math.floor((plan.duration * w / sum) * 100) / 100;
    used += duration;
    return { ...base, style: 'caption', tagline: '', fx: 'orbits', ...beat, ...(plan.fx ? { fx: plan.fx } : {}), id: rid(), duration };
  });
  let at = 0;
  const subtitles = plan.subtitles ? scenes.map((x) => { const sub = { start: +at.toFixed(2), end: +(at + x.duration).toFixed(2), text: x.voiceover || [x.caption, x.tagline].filter(Boolean).join('. ') }; at += x.duration; return sub; }).filter((x) => x.text) : [];
  return { doc: { aspect: plan.aspect, fps: plan.fps || 30, res: plan.res || 720, template: plan.template, intro: '', outro: '', subtitles, audio: [], scenes } };
}

const pick = (v, list) => (list.includes(v) ? v : undefined);
/** Validated editor/pipeline overrides applied on top of a parsed command. */
export function applyOverrides(plan, o = {}) {
  const out = { ...plan };
  const set = (k, v) => { if (v !== undefined && v !== '' && v !== null) out[k] = v; };
  set('template', pick(o.template, [...TEMPLATES.map((t) => t.id), 'logo', 'video', 'storyboard', 'animate']));
  set('aspect', pick(o.aspect, ['16:9', '9:16', '1:1']));
  if (Number(o.duration) >= 5 && Number(o.duration) <= 60) out.duration = Number(o.duration);
  set('transition', pick(o.transition, ['cut', 'fade', 'slide', 'zoom']));
  set('motion', pick(o.motion, ['none', 'zoom-in', 'zoom-out', 'pan']));
  set('anim', pick(o.anim, ['rise', 'type', 'pop']));
  set('fx', pick(o.fx, ['none', 'gradient', 'particles', 'grid', 'waves', 'bokeh', 'rays', 'orbits']));
  if (Array.isArray(o.lines)) { const lines = o.lines.map((l) => String(l).trim().slice(0, 200)).filter(Boolean).slice(0, 20); if (lines.length) out.lines = lines; }
  return out;
}
