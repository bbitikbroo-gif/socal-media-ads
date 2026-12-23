import { useState } from 'react';
import { Bot, X } from 'lucide-react';
import { api, useApi, useApp } from './lib';
import { queueCommand } from './CommandBar';

// Answers from application data. An AI model is used only when connected and explicitly chosen for that question.
export default function Assistant() {
  const { confirm, can } = useApp();
  const [open, setOpen] = useState(false), [q, setQ] = useState(''), [model, setModel] = useState('');
  const [log, setLog] = useState<{ me?: boolean; t: string }[]>([{ t: 'I answer from your project data. Try “what is blocking?”, “pending approvals”, “connections” or “open whiteboard”.' }]);
  const { data: agents } = useApi(open ? '/agents' : null);
  const ask = async () => {
    const text = q.trim(); if (!text) return;
    setQ(''); setLog((l) => [...l, { me: true, t: text }]);
    const say = (t: string) => setLog((l) => [...l, { t }]);
    try {
      if (text.startsWith('/')) { queueCommand(text); return say('Sent to Command to video.'); }
      if (model) {
        if (!(await confirm('This sends your question to a paid AI API. Continue?'))) return;
        const [provider, m] = model.split('|');
        return say((await api('/ai/assistant', 'POST', { question: text, provider, model: m, approvePaid: true })).answer);
      }
      const nav = text.match(/open (\w+)/i);
      if (nav) { const map: any = { whiteboard: 'whiteboard', image: 'image', video: 'video', compliance: 'compliance', projects: 'projects', integrations: 'integrations', approvals: 'reviews' }; if (map[nav[1].toLowerCase()]) { location.hash = '#/' + map[nav[1].toLowerCase()]; return say('Opened.'); } }
      if (/block|status|wrong|why/i.test(text)) {
        const ps = await api('/projects');
        if (!ps.length) return say('There are no projects yet.');
        const out = await Promise.all(ps.slice(0, 5).map(async (p: any) => { const e = await api(`/projects/${p.id}/evaluate`); return `${p.name}: ${e.status}${e.findings[0] && !e.eligible ? ' — ' + e.findings[0].message : ''}`; }));
        return say(out.join('\n'));
      }
      if (/pending|approv|review/i.test(text)) { const r = (await api('/reviews')).filter((x: any) => x.status === 'pending'); return say(r.length ? `${r.length} review(s) pending. Open Approvals & Exports.` : 'No pending reviews.'); }
      if (/connect|api|model/i.test(text)) { const i = await api('/integrations'); return say(i.providers.map((p: any) => `${p.name}: ${p.status}`).join('\n')); }
      say('I can report blockers, pending approvals and connection status, or open a studio. For open questions, connect a model in Integrations.');
    } catch (e: any) { say(e.message); }
  };
  return (
    <div className="fixed bottom-4 right-4 z-50">
      {open && <div className="glass p-3 mb-2 w-[min(360px,calc(100vw-32px))]" style={{ background: 'var(--bg2)' }}>
        <div className="flex justify-between items-center mb-2"><b>Assistant</b><button className="btn icon sm" aria-label="Close assistant" onClick={() => setOpen(false)}><X size={14} /></button></div>
        <div className="max-h-64 overflow-auto space-y-2 mb-2">{log.map((m, i) => <div key={i} className={`whitespace-pre-wrap rounded-lg px-3 py-2 text-[13px] ${m.me ? 'info badge !block !rounded-lg !font-normal' : 'bg-white/5'}`}>{m.t}</div>)}</div>
        {can('ai') && !!agents?.models.text.length && <select className="mb-2" value={model} onChange={(e) => setModel(e.target.value)} aria-label="Assistant engine"><option value="">Data lookup (free, no AI)</option>{agents.models.text.map((m: any) => <option key={m.provider + m.model} value={`${m.provider}|${m.model}`}>AI: {m.model}</option>)}</select>}
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); ask(); }}><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask…" aria-label="Question" /><button className="btn primary">Send</button></form>
      </div>}
      <button className="btn primary !rounded-full !min-h-12 !px-4 ml-auto flex" onClick={() => setOpen(!open)} aria-label="AI assistant"><Bot size={20} /></button>
    </div>
  );
}
