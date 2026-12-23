import { useEffect, useState } from 'react';
import { api, useApi, useApp, saveBlob } from '../lib';
import { Card, PageHead, Field, Badge, Empty, ProjectSelect } from '../ui';

const LANGS: [string, string, boolean?][] = [['en', 'English'], ['bn', 'বাংলা'], ['hi', 'हिन्दी'], ['ar', 'العربية', true], ['ur', 'اردو', true], ['es', 'Español'], ['pt', 'Português']];
// Starting drafts only. Legal wording differs by market and must be checked by a native-speaking reviewer.
const DISCLOSURE: Record<string, string> = {
  en: '18+ only. Gambling can be addictive. Play responsibly. Terms apply.', bn: 'শুধুমাত্র 18+। জুয়া আসক্তিকর হতে পারে। দায়িত্বশীল থাকুন। শর্ত প্রযোজ্য।', hi: 'केवल 18+। जुआ लत बन सकता है। जिम्मेदारी से खेलें। नियम व शर्तें लागू।',
  ar: 'للبالغين 18+ فقط. قد تسبب المقامرة الإدمان. العب بمسؤولية. تطبق الشروط.', ur: 'صرف 18+۔ جوا لت بن سکتا ہے۔ ذمہ داری سے کھیلیں۔ شرائط لاگو ہیں۔', es: 'Solo 18+. El juego puede ser adictivo. Juega con responsabilidad. Se aplican términos.', pt: 'Somente 18+. Apostas podem causar dependência. Jogue com responsabilidade. Termos se aplicam.',
};
const EMPTY = { headline: '', body: '', cta: '', disclosure: '' };

export default function Multilingual() {
  const { run, can, confirm } = useApp();
  const [projectId, setProject] = useState(''), [lang, setLang] = useState('bn'), [f, setF] = useState<any>(EMPTY), [dirty, setDirty] = useState(false), [ai, setAi] = useState('');
  const { data: all } = useApi<any[]>('/translations');
  const { data: projects } = useApi<any[]>('/projects');
  const { data: agents } = useApi('/agents');
  const p = projects?.find((x) => x.id === projectId), rec = all?.find((t) => t.projectId === projectId && t.lang === lang);
  const [, name, rtl] = LANGS.find((l) => l[0] === lang)!;
  useEffect(() => { setDirty(false); setAi(''); }, [projectId, lang]);
  useEffect(() => { if (!dirty) setF(rec ? { ...EMPTY, ...rec } : EMPTY); }, [rec?.updated, projectId, lang, dirty]);
  const translator = agents?.agents.find((a: any) => a.key === 'translator');
  const edit = (k: string, v: string) => { setF({ ...f, [k]: v }); setDirty(true); };
  return <>
    <PageHead title="Multilingual Studio" sub="Translations stay drafts until a reviewer signs them off; edits reset that sign-off and any approval."><ProjectSelect value={projectId} onChange={setProject} /></PageHead>
    <div className="flex gap-2 flex-wrap mb-3">{LANGS.map(([k, l]) => { const t = all?.find((x) => x.projectId === projectId && x.lang === k); return <button key={k} className={`btn ${k === lang ? 'primary' : ''}`} onClick={() => setLang(k)}>{l}{t && <Badge s={t.status} />}</button>; })}</div>
    {!p ? <Card><Empty>Select a project.</Empty></Card> : <div className="grid gap-3 lg:grid-cols-2 items-start">
      <Card title="Source copy">{(['headline', 'body', 'cta', 'disclosure'] as const).map((k) => <div key={k} className="mb-3"><div className="muted text-xs capitalize">{k}</div><div className="whitespace-pre-wrap">{p.copy?.[k] || '—'}</div></div>)}</Card>
      <Card title={`${name}${rtl ? ' · right-to-left' : ''}`} action={rec && <Badge s={rec.status} />}>
        <div dir={rtl ? 'rtl' : 'ltr'} lang={lang} className="space-y-2">{(['headline', 'body', 'cta', 'disclosure'] as const).map((k) => <Field key={k} label={k}><textarea value={f[k]} onChange={(e) => edit(k, e.target.value)} style={{ minHeight: k === 'body' || k === 'disclosure' ? 80 : 42 }} /></Field>)}</div>
        <div className="flex gap-2 flex-wrap mt-3">
          <button className="btn" onClick={() => edit('disclosure', DISCLOSURE[lang])}>Insert disclosure draft</button>
          <button className="btn primary" disabled={!can('project.write')} onClick={async () => { if (await run(() => api(`/translations/${projectId}/${lang}`, 'PUT', f), 'Draft saved')) setDirty(false); }}>Save draft</button>
          {can('review.decide') && <button className="btn" disabled={!rec || dirty || rec.status === 'reviewed'} onClick={() => run(() => api(`/translations/${projectId}/${lang}`, 'PUT', { review: true }), 'Marked reviewed')}>Mark reviewed</button>}
          <button className="btn" disabled={!f.headline && !f.body} onClick={() => saveBlob(new Blob([[f.headline, f.body, f.cta, f.disclosure].filter(Boolean).map((t, i) => `${i + 1}\n00:00:${String(i * 4).padStart(2, '0')},000 --> 00:00:${String(i * 4 + 4).padStart(2, '0')},000\n${t}\n`).join('\n')]), `${p.name}-${lang}${rec?.status === 'reviewed' && !dirty ? '' : '-DRAFT-unreviewed'}.srt`)}>Subtitles (SRT)</button>
          {rec && <button className="btn danger" onClick={async () => (await confirm('Delete this translation?')) && run(() => api(`/translations/${rec.id}`, 'DELETE'), 'Deleted')}>Delete</button>}
        </div>
        <div className="mt-3">{translator?.provider && agents?.freeOnly === false ? <button className="btn" onClick={async () => { if (!(await confirm('Call a paid AI API to draft this translation?'))) return; const r = await run(() => api('/agents/translator/run', 'POST', { projectId, approvePaid: true, prompt: `Translate the current copy into ${name}. Return headline, body, call to action and disclosure, each labelled.` })); if (r) setAi(r.output); }}>Draft with {translator.model}</button> : <span className="muted text-xs"><Badge s="NOT CONNECTED">AI translation: NOT CONNECTED</Badge> Enter a human translation; the Translation Agent gives a <a href="#/agents" style={{ color: 'var(--c)' }}>local worksheet</a>.</span>}
          {ai && <><textarea className="mt-2" readOnly value={ai} dir="auto" aria-label="AI draft" style={{ minHeight: 160 }} /><p className="muted text-xs">Copy the parts you accept into the fields, then save and review.</p></>}
        </div>
      </Card>
    </div>}
  </>;
}
