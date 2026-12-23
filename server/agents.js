// Local deterministic tools for all 20 agents. Reads recorded application data only. No generative AI, no provider calls.
// Every agent exposes several "skills": deterministic rules, templates and checklists over your own records.
import { db, list, get, settings, verifyAudit, freeOnly, DATA } from './db.js';
import { evaluateProject, exportGate, runAudit, countBy, HttpError } from './core.js';
import { screenText, PLATFORMS, REASONS, preflight } from './compliance.js';
import { publicStatus } from './providers.js';
import { parseCommand, buildDoc, conceptFor } from './commands.js';
import { TEMPLATES as VIDEO_TEMPLATES } from './templates.js';
import fs from 'node:fs';

export const ADMIN_AGENTS = ['security', 'integration'];
const NEEDS_PROJECT = ['orchestrator', 'video', 'motion', 'writer', 'translator', 'legal', 'license', 'rg', 'landing', 'compliance'];
const CREATIVE_TOOLS = ['creative_director', 'video', 'motion', 'writer'];
const LABEL = 'LOCAL DETERMINISTIC TOOL — rules and templates, not generative AI.';
export const isAdmin = (u) => ['owner', 'admin'].includes(u.role);
export const sees = (u, p) => ['owner', 'admin', 'reviewer'].includes(u.role) || p.ownerId === u.id || (p.memberIds || []).includes(u.id);
const day = (s) => (s ? String(s).slice(0, 10) : 'never');
const lines = (arr, empty = '(none)') => (arr.length ? arr.map((x) => '- ' + x).join('\n') : empty);
const AUDIT_ROLES = ['owner', 'admin', 'creative', 'reviewer'];

// Skill catalogue: what each agent can do locally. Shown in the Agents page.
export const SKILLS = {
  orchestrator: ['Gate plan with next action', 'Blocker list with fixes', 'Risk summary', 'Steps-remaining estimate', 'Approval status'],
  creative_director: ['Concept options from template library', 'Colour palette suggestions', 'Format & aspect recommendations', 'Hook angles', 'CTA ideas'],
  image: ['Image & licence inventory', 'Aspect-ratio recommendations', 'Alt-text drafts', 'File naming convention', 'Licence-gap check', 'Editing route'],
  video: ['Storyboard from project copy', 'Scene timing plan', 'Caption plan', 'Thumbnail text ideas', 'Audio plan', 'Export checklist', 'Render settings', 'Native AI video'],
  motion: ['Per-scene motion plan', 'Transition library', 'Easing suggestions', 'Text-animation rules', 'Readability warnings'],
  voice: ['Uploaded-audio inventory', 'Recording script from scenes', 'Pacing guide', 'Pronunciation notes', 'Line timing estimate', 'Text-to-speech'],
  writer: ['Copy draft skeleton', 'Headline variants', 'CTA variants', 'Body structure', 'Tone checklist', 'Claim check', 'Platform length check'],
  translator: ['Localization worksheet', 'Per-language status', 'Glossary template', 'Review checklist', 'SRT cue plan', 'Entry route'],
  policy: ['Policy checklist from stored records', 'Per-platform notes', 'Fetch status', 'Expiry warnings', 'Missing-record list'],
  legal: ['Jurisdiction record lookup', 'Required-disclosure checklist', 'Age-requirement check', 'Prohibited-claim check'],
  license: ['Licence & authorization evidence', 'Expiry warnings', 'Evidence checklist', 'Missing-item list'],
  rg: ['Safer-gambling keyword screen', 'Age-gate checklist', 'Notice checklist', 'Promo-terms checklist'],
  landing: ['Landing-page audit', 'Fix priority list', 'Critical-failure summary'],
  compliance: ['Full screening findings', 'Per-creative export gate', 'Prioritized fix list', 'White-hat pre-flight (per-platform readiness)', 'Disclaimer'],
  review: ['Pending-review queue', 'Decision checklist', 'Conflict-of-interest warnings', 'Approval validity'],
  rejection: ['Notice analysis (keyword rules)', 'Recorded-notice history', 'Appeal structure template', 'Common-cause list'],
  export: ['Export readiness per creative', 'File manifest', 'Missing-file check', 'Export checklist', 'Publishing'],
  integration: ['Connection status (no test call)', 'Setup checklist', 'FREE ONLY status', 'Native generation'],
  security: ['Audit-chain verification', 'Database integrity', 'Session & login summary', 'Permission matrix', 'Emergency-stop status', 'Encryption key', 'Recent audit events', 'Scope'],
  analytics: ['Activity counts from records', 'Status breakdown', 'Recent-activity summary', 'Export history'],
};

export async function runLocal(key, { project: p, user, prompt = '' }) {
  if (NEEDS_PROJECT.includes(key) && !p) throw new HttpError(400, 'Select a project for this agent');
  const visible = new Set(list('project').filter((x) => sees(user, x)).map((x) => x.id));
  const mine = (type) => list(type).filter((x) => (p ? x.projectId === p.id : visible.has(x.projectId) || (!x.projectId && isAdmin(user))));
  const ev = p ? evaluateProject(p.id) : null;
  if (p?.category === 'gambling' && CREATIVE_TOOLS.includes(key) && evaluateProject(p.id, { skip: ['landing', 'translations'] }).findings.some((f) => ['prohibited', 'authorization', 'unverified'].includes(f.severity)))
    throw new HttpError(403, 'Regulated creative generation is locked until jurisdiction, licence, platform authorization and policy are verified.');
  const findings = (codes) => ev.findings.filter((f) => !codes || codes.includes(f.code)).map((f) => `${f.severity}: ${f.message}${f.fix ? ' → ' + f.fix : ''}`);
  const videos = () => mine('creative').filter((c) => c.kind === 'video').sort((a, b) => String(b.updated).localeCompare(a.updated));
  const storyboard = () => {
    const cmd = parseCommand('/storyboard 30s');
    const built = buildDoc(cmd, { copy: p.copy || {}, brief: p.brief || '' });
    if (built.error) throw new HttpError(422, 'Add a brief or copy to the project first.');
    return conceptFor(cmd, built.doc).script.map((x) => `${x.at}s (${x.seconds}s) ${x.title}: ${x.onScreen || '(visual)'}`);
  };
  const skill = (name, body) => `SKILL: ${name}\n${body}`;

  const tools = {
    orchestrator: () => {
      const has = (codes) => ev.findings.some((f) => codes.includes(f.code) && f.severity !== 'info');
      const creatives = mine('creative');
      const gates = creatives.map((c) => ({ c, g: exportGate(p.id, c.id) }));
      const steps = [
        ['Brief', !!p.brief?.trim()], ['Jurisdiction', !has(['NO_COUNTRY', 'JURISDICTION', 'JURISDICTION_STALE', 'REGION', 'AGE', 'DISGUISED'])], ['Licence', !has(['OPERATOR', 'LICENSE'])],
        ['Platform authorization', !has(['NO_PLATFORM', 'PLATFORM_AUTH'])], ['Creative saved', creatives.length > 0], ['Screening', ev.eligible], ['Export gate (incl. approval)', gates.some((x) => x.g.allowed)],
      ];
      const next = steps.find(([, ok]) => !ok);
      const blockers = ev.findings.filter((f) => f.severity !== 'info');
      const remaining = steps.filter(([, ok]) => !ok).length;
      return [
        skill('Gate plan with next action', `PLAN (nothing was changed or run)\n${steps.map(([n, ok]) => `[${ok ? 'x' : ' '}] ${n}`).join('\n')}\n\nNext action: ${next ? next[0] : 'Export from the studio or Approvals & Exports.'}\nTo execute gates in order, run a workflow on the Whiteboard.`),
        skill('Blocker list with fixes', lines(blockers.map((f) => `${f.severity}: ${f.message}${f.fix ? ' → ' + f.fix : ''}`))),
        skill('Risk summary', `Status: ${ev.status}\nFindings: ${ev.findings.length} total, ${blockers.length} blocking.\nCategory: ${p.category} · Country: ${p.country || '(unset)'} · Platforms: ${(p.platforms || []).join(', ') || '(none)'}`),
        skill('Steps-remaining estimate', `${remaining} of ${steps.length} gates open. ${remaining === 0 ? 'Ready for export.' : 'Work the blockers above in order; each fix unlocks the next gate.'}`),
        skill('Approval status', (() => { const appr = mine('review').filter((r) => r.status === 'approved'); return appr.length ? `Approved: ${appr.map((r) => `${get('project', r.projectId)?.name || r.projectId} by ${r.decidedByName || '?'} on ${day(r.decidedAt || r.created)}`).join('; ')}` : 'No human approval recorded yet. Submit for review from Projects.'; })()),
      ].join('\n\n');
    },
    creative_director: () => {
      const awareness = p?.category === 'responsible_gaming';
      const pool = VIDEO_TEMPLATES.filter((t) => (awareness ? t.id === 'gaming' : t.id !== 'gaming'));
      const words = `${prompt} ${p?.name || ''} ${p?.brief || ''}`.toLowerCase();
      const ranked = [...pool].sort((a, b) => Number(words.includes(b.id) || words.includes(b.name.split(' ')[0].toLowerCase())) - Number(words.includes(a.id) || words.includes(a.name.split(' ')[0].toLowerCase()))).slice(0, 3);
      const brand = (p?.name || 'Your brand').slice(0, 40);
      const palettes = [['#f5c26b', '#0b0f17', '#ffffff'], ['#67e8f9', '#0b0f17', '#ffffff'], ['#fb923c', '#111827', '#ffffff'], ['#34d399', '#0b0f17', '#ffffff']];
      return [
        skill('Concept options from template library', `CONCEPT OPTIONS (keyword match, not creative judgement)\n\n${ranked.map((t, i) => `${i + 1}. ${t.name} — ${t.description}\n   ${t.aspect}, ${t.duration}s, accent ${t.accent}\n   Command: /${t.id} ${awareness ? '' : brand}`).join('\n\n')}`),
        skill('Colour palette suggestions', lines(palettes.map((c, i) => `Option ${i + 1}: accent ${c[0]}, background ${c[1]}, text ${c[2]} — keep contrast high for text overlays.`))),
        skill('Format & aspect recommendations', lines(['16:9 for in-feed video and YouTube', '9:16 for Reels / Shorts / TikTok', '1:1 for feed posts', '1200x628 PNG for link ads (Image Studio)'])),
        skill('Hook angles', lines([`Open with the product name: "${brand}"`, 'Lead with the strongest fact from the brief', 'Show the result before the process', 'Ask one question the viewer can answer'])),
        skill('CTA ideas', lines(['Learn more', 'See details', 'Get started', 'Shop now', 'Book a demo'])),
      ].join('\n\n');
    },
    image: () => {
      const images = list('asset').filter((a) => a.mime.startsWith('image') && (!a.projectId || visible.has(a.projectId)) && (!p || !a.projectId || a.projectId === p.id));
      const unlicensed = images.filter((a) => !a.license);
      return [
        skill('Image & licence inventory', `IMAGE INVENTORY (${images.length})\n${lines(images.slice(0, 40).map((a) => `${a.name} · ${a.origin || 'upload'} · licence: ${a.license || 'NOT RECORDED'}`))}`),
        skill('Aspect-ratio recommendations', lines(['1200x628 — link ads', '1080x1080 — feed posts', '1080x1920 — stories / reels', '1920x1080 — video thumbnails'])),
        skill('Alt-text drafts', lines(images.slice(0, 10).map((a) => `${a.name}: [describe the image in one sentence for screen readers]`))),
        skill('File naming convention', 'project-name__purpose__WxH.png (e.g. green-tea__link-ad__1200x628.png)'),
        skill('Licence-gap check', unlicensed.length ? `${unlicensed.length} image(s) have no licence recorded — they block export. Record the licence in Asset Library.` : 'All images have a licence recorded.'),
        skill('Editing route', 'Edit locally in Image Studio (layers, text, filters, plain-background removal, PNG export). Text-to-image and AI editing: NOT CONNECTED. Import an image you have rights to in Asset Library.'),
      ].join('\n\n');
    },
    video: () => {
      const v = videos()[0];
      const scenes = v ? v.doc.scenes || [] : [];
      const total = scenes.reduce((n, s) => n + (s.duration || 0), 0);
      const captions = scenes.map((s) => s.caption).filter(Boolean);
      return [
        skill('Storyboard from project copy', (() => { try { return `STORYBOARD DRAFT (not saved)\n${lines(storyboard())}\n\nCreate an editable video in Video & Motion with: /storyboard 30s`; } catch (e) { return e.message; } })()),
        skill('Scene timing plan', v ? `Latest video "${v.name}": ${scenes.length} scenes, ${total.toFixed(1)}s total.\n${lines(scenes.map((s, i) => `Scene ${i + 1} "${s.title}": ${s.duration}s${s.duration < 1.5 ? ' — too short to read' : ''}`))}` : 'No video in this project yet. Create one in Video & Motion first.'),
        skill('Caption plan', captions.length ? lines(captions) : 'No captions yet. Add captions in the scene inspector; keep each under ~40 characters.'),
        skill('Thumbnail text ideas', lines([String(p.copy?.headline || p.name).slice(0, 30), 'One benefit, three words max', 'Product name + one fact'])),
        skill('Audio plan', 'Upload audio in the video audio mixer (Asset Library → Import video file for video). Audio is mixed locally; nothing is uploaded anywhere.'),
        skill('Export checklist', lines(['Creative saved', 'Screening passed', 'Human approval recorded', 'Licences recorded for every asset', 'Render & export from Video & Motion'])),
        skill('Render settings', lines(['720p for fast review, 1080p for final', '30 fps is enough for most ads', 'WebM for web, MP4 for platforms that reject WebM', 'Keep under 60s unless the platform allows longer'])),
        skill('Native AI video', 'NOT CONNECTED. Import media you made elsewhere through Asset Library.'),
      ].join('\n\n');
    },
    motion: () => {
      const v = videos()[0];
      const scenes = v ? v.doc.scenes || [] : [];
      const plan = scenes.map((s, i) => `Scene ${i + 1} "${s.title}" (${s.duration}s): camera ${i % 2 ? 'zoom-out' : 'zoom-in'}, transition ${i ? (s.duration < 3 ? 'cut' : 'fade') : 'cut'}, text ${String(s.caption || '').length > 40 ? 'rise' : 'pop'}${s.duration < 1.5 ? ' — WARNING: too short to read' : ''}${String(s.caption || '').length > s.duration * 20 ? ' — WARNING: text may be too long for this duration' : ''}`);
      return [
        skill('Per-scene motion plan', v ? `MOTION PLAN for "${v.name}" (suggestions only; nothing changed)\n${lines(plan)}\nApply them in the scene inspector.` : 'No video in this project yet. Create one in Video & Motion first.'),
        skill('Transition library', lines(['cut — fast, for short scenes (<3s)', 'fade — smooth, for longer scenes', 'slide — for product showcases', 'zoom — for emphasis on one element'])),
        skill('Easing suggestions', lines(['ease-out for text entrances', 'ease-in-out for camera moves', 'linear for loops and tickers'])),
        skill('Text-animation rules', lines(['Headlines: rise or pop', 'Captions: fade in, hold, fade out', 'Never animate text faster than it can be read'])),
        skill('Readability warnings', scenes.length ? lines(scenes.filter((s) => s.duration < 1.5 || String(s.caption || '').length > s.duration * 20).map((s) => `"${s.title}" needs more time or shorter text`)) : '(no scenes to check)'),
      ].join('\n\n');
    },
    voice: () => {
      const audio = list('asset').filter((a) => a.mime.startsWith('audio') && (!a.projectId || visible.has(a.projectId)) && (!p || !a.projectId || a.projectId === p.id));
      const script = (p ? videos()[0]?.doc.scenes || [] : []).map((s) => s.voiceover).filter(Boolean);
      const words = script.join(' ').split(/\s+/).filter(Boolean).length;
      return [
        skill('Uploaded-audio inventory', `UPLOADED AUDIO (${audio.length})\n${lines(audio.map((a) => `${a.name} · licence: ${a.license || 'NOT RECORDED — blocks export'}`))}`),
        skill('Recording script from scenes', lines(script, p ? '(no voiceover lines)' : '(select a project)')),
        skill('Pacing guide', lines(['~150 words per minute for a calm read', 'Pause 0.5s between scenes', 'Emphasise the product name once'])),
        skill('Pronunciation notes', lines(['Write numbers as words ("twenty", not "20")', 'Spell out abbreviations the first time', 'Mark stress on brand names in the script'])),
        skill('Line timing estimate', script.length ? `Script: ${words} words ≈ ${(words / 150 * 60).toFixed(0)}s at 150 wpm. Split into ${script.length} line(s).` : '(no script lines)'),
        skill('Text-to-speech', 'NOT CONNECTED. Record the script yourself, then upload it in the video audio mixer.'),
      ].join('\n\n');
    },
    writer: () => {
      const brief = String(p.brief || '').trim();
      const body = brief.split(/(?<=[.!?।])\s+/).slice(0, 2).join(' ').slice(0, 200) || '[describe the product factually]';
      const head = String(p.name).slice(0, 60);
      return [
        skill('Copy draft skeleton', `COPY DRAFT SKELETON — unreviewed, not saved, no claims added\nheadline: ${head}\nbody: ${body}\ncta: Learn more\ndisclosure: ${p.category === 'general' ? '[add any required terms]' : `${p.targetMinAge || 18}+ only. [add responsible-gambling message, help resource and full terms]`}`),
        skill('Headline variants', lines([head, `${head} — details inside`, `Discover ${head}`, `${head}: what you need to know`])),
        skill('CTA variants', lines(['Learn more', 'See details', 'Get started', 'Shop now', 'Book a demo', 'Read the terms'])),
        skill('Body structure', lines(['One fact per sentence', 'Name the product in the first line', 'End with the call to action', 'No unverified claims'])),
        skill('Tone checklist', lines(['Plain language', 'No hype words ("best", "guaranteed", "free")', 'No urgency pressure', 'No targeting of vulnerable groups'])),
        skill('Claim check', `Screening of the current project: ${ev.status}. Edit and check every line before using it.`),
        skill('Platform length check', lines([`Headline: ${head.length} chars — Google Ads headlines stop at 30, Meta truncates around 40`, `Body: ${body.length} chars — keep the first 90 visible without "see more"`, 'CTA: one or two words reads best'])),
      ].join('\n\n');
    },
    translator: () => {
      const existing = list('translation').filter((t) => t.projectId === p.id);
      const source = ['headline', 'body', 'cta', 'disclosure'].map((k) => `${k}: ${p.copy?.[k] || '(empty)'}`);
      return [
        skill('Localization worksheet', `LOCALIZATION WORKSHEET — NOT TRANSLATED. Machine translation is NOT CONNECTED.\n\nSource:\n${lines(source)}`),
        skill('Per-language status', lines(['bn', 'hi', 'ar', 'ur', 'es', 'pt'].map((l) => `${l}: ${existing.find((t) => t.lang === l)?.status || 'missing'}`))),
        skill('Glossary template', lines(['Brand name: [keep untranslated]', 'Product name: [keep or transliterate]', 'Legal terms: [translate with a reviewer]'])),
        skill('Review checklist', lines(['A native speaker read it', 'Disclosure translated word for word', 'Numbers and dates checked', 'Reviewer signed off in Multilingual'])),
        skill('SRT cue plan', 'One cue per field (headline, body, cta, disclosure), 4s each. Unsigned files are named -DRAFT-unreviewed.'),
        skill('Entry route', 'Enter human translations in Multilingual; a reviewer must sign them off.'),
      ].join('\n\n');
    },
    policy: () => {
      const wanted = p?.platforms?.length ? p.platforms : PLATFORMS;
      const rows = wanted.map((pf) => get('policy', 'pol_' + pf)).filter(Boolean);
      const missing = wanted.filter((pf) => !get('policy', 'pol_' + pf));
      return [
        skill('Policy checklist from stored records', `POLICY CHECKLIST (no page was fetched by this run)\n\n${rows.map((r) => `${r.platform}: ${r.title}\n  source: ${r.url || '(add an official URL)'}\n  record: ${r.status}, verified ${day(r.verifiedAt)}${r.verifiedAt && Date.now() - Date.parse(r.verifiedAt) > 90 * 864e5 ? ' — EXPIRED (90 days)' : ''}\n  [ ] retrieved the official page  [ ] read the full policy  [ ] checked country and age limits  [ ] reviewer marked verified`).join('\n\n')}`),
        skill('Per-platform notes', lines(rows.map((r) => `${r.platform}: ${r.status === 'verified' ? 'record verified' : 'NOT verified — fetch the official page in Compliance'}`))),
        skill('Fetch status', 'Use "Fetch" in Compliance Center to retrieve the official page text. This run fetched nothing.'),
        skill('Expiry warnings', lines(rows.filter((r) => r.verifiedAt && Date.now() - Date.parse(r.verifiedAt) > 90 * 864e5).map((r) => `${r.platform}: verification expired — re-verify`))),
        skill('Missing-record list', lines(missing.map((pf) => `${pf}: no policy record — add one in Compliance`))),
      ].join('\n\n');
    },
    legal: () => {
      const code = String(p.country || '').toUpperCase(), j = list('jurisdiction').find((x) => x.code === code);
      return [
        skill('Jurisdiction record lookup', `JURISDICTION RECORD for ${code || '(no country set)'} — recorded facts, not legal advice\n${j ? `${j.name}: ${j.status}\nbasis: ${j.basis || '(none)'}\nsource: ${j.sourceUrl || '(none)'}\nverified: ${day(j.verifiedAt)}\nminimum age: ${j.minAge || 18}` : 'No record. Unrecorded means not verified.'}`),
        skill('Required-disclosure checklist', lines(['Terms and conditions linked', 'Age restriction stated', 'Responsible-use message (regulated categories)', 'Help resource named'])),
        skill('Age-requirement check', lines(findings(['AGE', 'AGE_NOTICE']))),
        skill('Prohibited-claim check', lines(findings(['NO_COUNTRY', 'JURISDICTION', 'JURISDICTION_STALE', 'REGION', 'DISGUISED']))),
      ].join('\n\n');
    },
    license: () => {
      const code = String(p.country || '').toUpperCase(), op = String(p.operatorName || '').trim().toLowerCase();
      const match = (r) => op && String(r.operator || '').trim().toLowerCase() === op;
      const row = (r, extra) => `${r.operator} · ${extra} · ${r.jurisdiction} · ${r.status} · expires ${day(r.expires)} · evidence ${r.registryUrl || r.evidenceUrl || '(none)'}`;
      const lics = list('license').filter(match), auths = list('authorization').filter(match);
      const expiring = [...lics, ...auths].filter((r) => r.expires && Date.parse(r.expires) - Date.now() < 90 * 864e5);
      return [
        skill('Licence & authorization evidence', `LICENCE EVIDENCE for operator "${p.operatorName || '(none)'}" in ${code || '(no country)'}\nTITAN X cannot query registries; a reviewer must check the evidence link.\n\nLicences:\n${lines(lics.map((r) => row(r, 'no. ' + (r.number || '?'))))}\n\nPlatform authorizations:\n${lines(auths.map((r) => row(r, r.platform)))}`),
        skill('Expiry warnings', lines(expiring.map((r) => `${r.operator}: expires ${day(r.expires)} — renew soon`))),
        skill('Evidence checklist', lines(['Licence number recorded', 'Registry or evidence URL recorded', 'Jurisdiction matches the project country', 'Reviewer marked it verified'])),
        skill('Missing-item list', lines(findings(['OPERATOR', 'LICENSE', 'PLATFORM_AUTH']), p.category === 'gambling' ? '(none)' : 'Not a gambling project; no operator licence required.')),
      ].join('\n\n');
    },
    rg: () => {
      const texts = [p.brief, p.promoTerms, ...Object.values(p.copy || {}), ...mine('creative').flatMap((c) => [...(c.doc.layers || []).map((l) => l.text), ...(c.doc.scenes || []).flatMap((s) => [s.caption, s.tagline, s.voiceover]), c.doc.intro, c.doc.outro])].filter(Boolean);
      return [
        skill('Safer-gambling keyword screen', `SAFER-GAMBLING SCREENING (keyword rules; does not read images, video or audio)\nStatus: ${ev.status} · category: ${p.category}\n\nClaim matches:\n${lines(screenText(texts.join('\n')).map((f) => `${f.message} Evidence: "${f.evidence}"`))}`),
        skill('Age-gate checklist', lines(findings(['AGE', 'AGE_NOTICE']))),
        skill('Notice checklist', lines(findings(['RG_NOTICE', 'TERMS']))),
        skill('Promo-terms checklist', lines(findings(['AWARENESS_PROMO']))),
      ].join('\n\n');
    },
    landing: async () => {
      if (!p.landingUrl) return [
        skill('Landing-page audit', 'NOT RUN: the project has no destination URL. Add one in Projects, then run again.'),
        skill('Fix priority list', 'Nothing to fix yet — no destination URL.'),
        skill('Critical-failure summary', 'No audit run.'),
      ].join('\n\n');
      if (!AUDIT_ROLES.includes(user.role)) throw new HttpError(403, 'Your role lacks permission: audit.run');
      const a = await runAudit(p.landingUrl, p.id, user);
      const fails = a.checks.filter((c) => c.result === 'fail');
      return [
        skill('Landing-page audit', `LANDING AUDIT ${a.url}\n${a.passed} passed, ${a.failed} failed\n${lines(a.checks.map((c) => `${c.result.toUpperCase()} ${c.label}${c.result === 'pass' ? '' : ' → ' + c.fix}`))}\n\n${a.limitations || ''}`),
        skill('Fix priority list', lines(fails.map((c) => `${c.label} → ${c.fix}`))),
        skill('Critical-failure summary', fails.length ? `${fails.length} failing check(s). Fix them before submitting for review.` : 'No failing checks.'),
      ].join('\n\n');
    },
    compliance: () => {
      const rows = mine('creative').map((c) => { const g = exportGate(p.id, c.id); return `${c.name} (${c.kind}): ${g.allowed ? 'export allowed' : 'BLOCKED — ' + g.reasons.join(' ')}`; });
      const blocking = ev.findings.filter((f) => f.severity !== 'info');
      return [
        skill('Full screening findings', `COMPLIANCE SCREENING\nStatus: ${ev.status}\n\n${lines(findings())}`),
        skill('Per-creative export gate', lines(rows)),
        skill('Prioritized fix list', lines(blocking.map((f) => `${f.message}${f.fix ? ' → ' + f.fix : ''}`))),
        skill('White-hat pre-flight (per-platform readiness)', (() => { const pf = preflight({ project: p, texts: [], translations: mine('translation'), jurisdictions: list('jurisdiction'), licenses: list('license'), authorizations: list('authorization'), policies: list('policy'), audits: list('audit_report') }); return `Status: ${pf.status}\n${lines(pf.platforms.map((x) => `${x.platform}: ${x.ready ? 'READY' : 'BLOCKED — ' + x.blockers.join(' ')}`))}\n\nChecklist:\n${lines(pf.checklist.map(([n, ok]) => `[${ok ? 'x' : ' '}] ${n}`))}\n\n${pf.disclaimer}`; })()),
        skill('Disclaimer', ev.disclaimer),
      ].join('\n\n');
    },
    review: () => {
      const pending = mine('review').filter((r) => r.status === 'pending');
      const decider = ['owner', 'admin', 'reviewer'].includes(user.role);
      return [
        skill('Pending-review queue', `PENDING HUMAN REVIEWS (${pending.length})\nThis tool never approves anything.\n${lines(pending.map((r) => `${get('project', r.projectId)?.name} · by ${r.requestedByName} · ${day(r.created)}${r.evaluation?.regulated && r.requestedBy === user.id ? ' · you submitted it: another person must decide' : decider ? ' · you may decide in Approvals & Exports' : ' · needs a reviewer'}`))}`),
        skill('Decision checklist', lines(['Screening passed', 'Licences verified', 'Policy records verified', 'Landing page audited', 'Copy read line by line'])),
        skill('Conflict-of-interest warnings', lines(pending.filter((r) => r.requestedBy === user.id).map((r) => `${get('project', r.projectId)?.name}: you submitted this — another person must decide`))),
        skill('Approval validity', (() => { const appr = mine('review').filter((r) => r.status === 'approved'); if (!appr.length) return 'No approvals on record.'; return lines(appr.map((r) => { const g = exportGate(r.projectId, r.creativeId || null); return `${get('project', r.projectId)?.name || r.projectId}: ${g.allowed ? 'still valid' : 'INVALIDATED — content changed after approval (' + g.reasons.join(' ') + ')'}`; })); })()),
      ].join('\n\n');
    },
    rejection: () => {
      const match = prompt.trim().length >= 20 ? REASONS.filter(([re]) => re.test(prompt)).map(([, area, fix]) => `${area}: ${fix}`) : null;
      const past = mine('rejection');
      return [
        skill('Notice analysis (keyword rules)', match ? `ANALYSIS of pasted notice (not saved; use Rejection Analysis to keep it)\n${lines(match, 'No policy area recognised.')}` : 'Paste a notice (20+ characters) in the input box to analyse it.'),
        skill('Recorded-notice history', `RECORDED NOTICES (${past.length})\n${lines(past.slice(0, 20).map((r) => `${day(r.created)} ${r.platform}: ${r.matches.map((m) => m.area).join(', ') || 'unclassified'}`))}`),
        skill('Appeal structure template', lines(['State what changed', 'Cite the policy section you now meet', 'Link the evidence (licence, terms, landing page)', 'Ask for re-review'])),
        skill('Common-cause list', lines(['Missing age restriction', 'Unverified licence', 'Prohibited claim wording', 'Landing page mismatch'])),
      ].join('\n\n');
    },
    export: () => {
      const creatives = mine('creative').slice(0, 30);
      const done = mine('export');
      const blocked = creatives.filter((c) => !exportGate(c.projectId, c.id).allowed);
      return [
        skill('Export readiness per creative', `EXPORT READINESS\n${lines(creatives.map((c) => { const g = exportGate(c.projectId, c.id); return `${c.name}: ${g.allowed ? 'ready' : 'blocked — ' + g.reasons.join(' ')}`; }))}`),
        skill('File manifest', `EXPORTS ON RECORD (${done.length})\n${lines(done.slice(0, 20).map((e) => `${e.filename} · ${e.size} bytes · ${day(e.created)} · file ${fs.existsSync(`${DATA}/exports/${e.id}`) ? 'present' : 'MISSING'}`))}`),
        skill('Missing-file check', lines(done.filter((e) => !fs.existsSync(`${DATA}/exports/${e.id}`)).map((e) => `${e.filename}: file missing from disk`))),
        skill('Export checklist', lines(['Gate passed', 'Human approval recorded', 'Licences recorded', 'File downloaded from Approvals & Exports'])),
        skill('Publishing', 'Nothing is published anywhere.'),
      ].join('\n\n');
    },
    integration: () => [
      skill('Connection status (no test call)', `INTEGRATION STATUS (no connection was attempted)\nFREE ONLY: ${freeOnly() ? 'on — paid calls are refused' : 'OFF by operator'}\n${lines(publicStatus().map((i) => `${i.name}: ${i.status}`))}`),
      skill('Setup checklist', lines(['Add the key in Integrations', 'Keys are stored encrypted', 'Test the connection (admin)', 'Keep FREE ONLY on unless you approve paid calls'])),
      skill('FREE ONLY status', freeOnly() ? 'FREE ONLY is on: paid calls are refused.' : 'FREE ONLY is off: paid calls still need per-call approval.'),
      skill('Native generation', 'Native video, image, text and voice generation without a verified free allowance stay NOT CONNECTED. Import media you made elsewhere through Asset Library.'),
    ].join('\n\n'),
    security: () => {
      const chain = verifyAudit();
      const count = (sql, ...a) => db.prepare(sql).get(...a).n;
      const failed = count("SELECT COUNT(*) n FROM audit WHERE action='login.failed' AND at>?", new Date(Date.now() - 864e5).toISOString());
      const sessions = count('SELECT COUNT(*) n FROM sessions WHERE expires>?', Date.now());
      return [
        skill('Audit-chain verification', `audit chain: ${chain.ok ? 'intact' : 'BROKEN at #' + chain.brokenAt}`),
        skill('Database integrity', `database integrity: ${db.pragma('integrity_check', { simple: true })}`),
        skill('Session & login summary', `failed logins (24h): ${failed}\nactive sessions: ${sessions}`),
        skill('Permission matrix', lines(['owner: everything', 'admin: everything except owner setup', 'creative: create and run agents', 'reviewer: decide reviews, run agents', 'viewer: read only'])),
        skill('Emergency-stop status', `emergency stop: ${settings().emergencyStop ? 'ACTIVE' : 'off'}`),
        skill('Encryption key', `encryption key: ${process.env.TITANX_SECRET ? 'environment' : 'local key file (set TITANX_SECRET in production)'}`),
        skill('Recent audit events', lines(db.prepare('SELECT action, at FROM audit ORDER BY at DESC LIMIT 10').all().map((r) => `${day(r.at)} ${r.action}`))),
        skill('Scope', 'This is not a penetration test.'),
      ].join('\n\n');
    },
    analytics: () => {
      const runs = mine('execution');
      return [
        skill('Activity counts from records', `ACTIVITY REPORT (records you can access; no ad-platform performance data is connected)\n${JSON.stringify({ projects: p ? 1 : visible.size, creatives: countBy(mine('creative'), 'kind'), assets: mine('asset').length, reviews: countBy(mine('review'), 'status'), exports: mine('export').length, agentRuns: countBy(runs, 'status'), paidCallsRecorded: isAdmin(user) ? list('usage').length : 'admin only' }, null, 2)}`),
        skill('Status breakdown', lines(Object.entries(countBy(runs, 'status')).map(([s, n]) => `${s}: ${n}`))),
        skill('Recent-activity summary', lines(runs.slice(0, 10).map((r) => `${day(r.created)} ${r.agentName || r.agentKey}: ${r.status}`))),
        skill('Export history', lines(mine('export').slice(0, 10).map((e) => `${e.filename} · ${day(e.created)}`))),
      ].join('\n\n');
    },
  };
  if (!tools[key]) throw new HttpError(404, 'No local tool for this agent');
  return `${LABEL}\n\n${await tools[key]()}`;
}
