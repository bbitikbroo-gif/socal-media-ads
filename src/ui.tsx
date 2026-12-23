import { ReactNode } from 'react';
import { X } from 'lucide-react';
import { useApi } from './lib';

export const Card = ({ title, action, children, className = '' }: { title?: ReactNode; action?: ReactNode; children?: ReactNode; className?: string }) => (
  <section className={`glass card ${className}`}>
    {(title || action) && <div className="flex items-center justify-between gap-2 mb-3 flex-wrap"><h3 className="m-0 text-[15px] font-semibold">{title}</h3>{action}</div>}
    {children}
  </section>
);
export const PageHead = ({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) => (
  <header className="flex items-end justify-between gap-3 flex-wrap mb-5">
    <div><h1 className="text-2xl font-semibold m-0 grad-text">{title}</h1>{sub && <p className="muted m-0 mt-1 max-w-2xl">{sub}</p>}</div>
    <div className="flex gap-2 flex-wrap items-center">{children}</div>
  </header>
);
export const Field = ({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) => <label className={`field ${className}`}><span>{label}</span>{children}</label>;
export const Empty = ({ children }: { children: ReactNode }) => <div className="muted text-center py-8 px-3">{children}</div>;
export const Modal = ({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) => (
  <div className="overlay" role="dialog" aria-modal="true" aria-label={title}>
    <div className="glass modal">
      <div className="flex justify-between items-center mb-3"><h2 className="m-0 text-lg">{title}</h2><button className="btn icon" aria-label="Close" onClick={onClose}><X size={16} /></button></div>
      {children}
    </div>
  </div>
);

const TONE: Record<string, string> = {
  'Eligible for Human Review': 'ok', 'Requires Correction': 'warn', 'Authorization Required': 'warn', 'Policy Unverified': 'info', Prohibited: 'bad',
  verified: 'ok', approved: 'ok', succeeded: 'ok', CONNECTED: 'ok', reviewed: 'ok', pass: 'ok', ok: 'ok',
  pending: 'warn', waiting_approval: 'warn', warn: 'warn', draft: 'warn', UNTESTED: 'warn', correction: 'warn', authorization: 'warn',
  rejected: 'bad', failed: 'bad', blocked: 'bad', prohibited: 'bad', ERROR: 'bad', fail: 'bad', error: 'bad',
  running: 'info', unverified: 'info', info: 'info',
};
export const Badge = ({ s, children }: { s?: string; children?: ReactNode }) => <span className={`badge ${TONE[s || ''] || 'off'}`}>{children ?? String(s).replace(/_/g, ' ')}</span>;

export const Findings = ({ ev }: { ev: any }) => !ev ? null : (
  <div>
    <div className="flex items-center gap-2 flex-wrap mb-2"><Badge s={ev.status} /><span className="muted text-xs">{ev.findings.length} finding(s)</span></div>
    <ul className="list-none p-0 m-0 space-y-2 max-h-96 overflow-auto">
      {ev.findings.map((f: any, i: number) => (
        <li key={i} className="border border-[var(--line)] rounded-lg p-2.5">
          <div className="flex gap-2 items-start"><Badge s={f.severity} /><span>{f.message}</span></div>
          {f.evidence && <div className="muted text-xs mt-1">Evidence: “{f.evidence}”</div>}
          {f.fix && <div className="text-xs mt-1" style={{ color: 'var(--c)' }}>{f.fix}</div>}
        </li>
      ))}
    </ul>
    <p className="muted text-xs mt-2 mb-0">{ev.disclaimer}</p>
  </div>
);

export function ProjectSelect({ value, onChange, optional }: { value: string; onChange: (id: string) => void; optional?: boolean }) {
  const { data } = useApi<any[]>('/projects');
  return (
    <select aria-label="Project" value={value} onChange={(e) => onChange(e.target.value)} style={{ minWidth: 200, width: 'auto' }}>
      <option value="">{optional ? 'No project' : data?.length ? 'Select project…' : 'No projects yet'}</option>
      {data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  );
}
export const when = (s?: string) => (s ? new Date(s).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—');
