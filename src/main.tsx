import { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './styles.css';
import { LayoutDashboard, FolderKanban, Workflow, Image, Clapperboard, Library, ShieldCheck, ScanSearch, FileWarning, Languages, ClipboardCheck, Bot, Plug, LayoutTemplate, Settings2, Menu, PanelLeft, Maximize2, Minimize2, LogOut, Sparkles, OctagonX, Crown, User, Mail } from 'lucide-react';
import { api, setToken, getToken, store, AppProvider, useApp, useApi } from './lib';
import { Field } from './ui';
import Background from './Background';
import Assistant from './Assistant';
import Dashboard from './pages/Dashboard';
import Projects from './pages/Projects';
import ImageStudio from './pages/ImageStudio';
import VideoStudio from './pages/VideoStudio';
import { Assets, Reviews } from './pages/Library';
import { Compliance, Auditor, Rejections } from './pages/Compliance';
import Multilingual from './pages/Multilingual';
import { Agents, Integrations, Templates, Admin } from './pages/System';
import { UltraAdmin } from './pages/UltraAdmin';
import { ResetPassword } from './pages/ResetPassword';
import { Profile } from './pages/Profile';
import { OwnerSetup } from './pages/OwnerSetup';
const Whiteboard = lazy(() => import('./pages/Whiteboard'));

const NAV: [string, string, any, any][] = [
  ['dashboard', 'Command Center', LayoutDashboard, Dashboard], ['projects', 'Projects', FolderKanban, Projects], ['whiteboard', 'Whiteboard', Workflow, Whiteboard],
  ['image', 'Image Studio', Image, ImageStudio], ['video', 'Video & Motion', Clapperboard, VideoStudio], ['assets', 'Asset Library', Library, Assets],
  ['reviews', 'Approvals & Exports', ClipboardCheck, Reviews], ['compliance', 'Compliance Center', ShieldCheck, Compliance], ['auditor', 'Landing Auditor', ScanSearch, Auditor],
  ['rejections', 'Rejection Analysis', FileWarning, Rejections], ['languages', 'Multilingual', Languages, Multilingual], ['agents', 'AI Agents', Bot, Agents],
  ['integrations', 'Integrations', Plug, Integrations], ['templates', 'Templates', LayoutTemplate, Templates], ['admin', 'Super Admin', Settings2, Admin], ['ultra', 'Ultra Admin 2.0', Crown, UltraAdmin], ['profile', 'Profile', User, Profile], ['reset-password', 'Reset Password', Mail, ResetPassword],
];
export const THEMES = ['electric', 'violet', 'cyan', 'emerald', 'graphite'];

function AnnouncementsBanner() {
  const { data } = useApi('/announcements');
  if (!data?.length) return null;
  return <div className="glass card mb-3" style={{ borderColor: 'var(--c)' }}>{data.map((a: any) => <div key={a.id} className="mb-1"><b>{a.title}</b> <span className="muted">{a.body}</span></div>)}</div>;
}

function Shell() {
  const { user, can, live, run } = useApp();
  const [route, setRoute] = useState(location.hash.slice(2) || 'dashboard');
  const [mini, setMini] = useState(false), [open, setOpen] = useState(false), [full, setFull] = useState(false);
  const [theme, setTheme] = useState(store.getItem('titanx.theme') || 'electric');
  const [reduce, setReduce] = useState(store.getItem('titanx.reduce') === '1');
  const { data: dash } = useApi('/dashboard');
  useEffect(() => { const f = () => { setRoute(location.hash.slice(2) || 'dashboard'); setOpen(false); window.scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useEffect(() => { document.documentElement.dataset.theme = theme; store.setItem('titanx.theme', theme); }, [theme]);
  useEffect(() => { document.documentElement.classList.toggle('reduce', reduce); store.setItem('titanx.reduce', reduce ? '1' : '0'); }, [reduce]);
  const [key, ...args] = route.split('/');
  const items = NAV.filter(([k]) => !['admin', 'ultra'].includes(k) || can('admin'));
  const Page = (items.find(([k]) => k === key) || items[0])[3];
  return (
    <div className={`shell ${full ? 'full-workspace' : ''}`}>
      <Background off={reduce} theme={theme} />
      <nav className={`glass side ${mini ? 'mini' : ''} ${open ? 'open' : ''}`} aria-label="Main">
        <a href="#/dashboard" className="flex items-center gap-2.5 px-4 py-4 no-underline text-inherit">
          <span className="grid place-items-center rounded-xl w-9 h-9 flex-none font-bold text-white" style={{ background: 'linear-gradient(135deg,var(--a),var(--b))' }}>T</span>
          <span className="lbl"><b className="display block leading-tight">ARe TITAN X</b><span className="muted text-[11px]">Creative & Compliance OS</span></span>
        </a>
        {items.map(([k, label, Icon]) => <a key={k} href={`#/${k}`} title={label} className={`nav ${k === key ? 'on' : ''}`} aria-current={k === key ? 'page' : undefined}><Icon size={17} /><span className="lbl">{label}</span></a>)}
        <div className="h-4" />
      </nav>
      {open && <div className="fixed inset-0 z-30 bg-black/50" onClick={() => setOpen(false)} />}
      <main className="main">
        <AnnouncementsBanner />
        <div className="topbar flex items-center gap-2 mb-4 flex-wrap">
          <button className="btn icon mobile-only" aria-label="Open menu" onClick={() => setOpen(true)}><Menu size={17} /></button>
          <button className="btn icon max-[860px]:!hidden" aria-label="Collapse sidebar" onClick={() => setMini(!mini)}><PanelLeft size={17} /></button>
          <span className={`badge ${live ? 'ok' : 'off'}`}>{live ? '● Live' : '○ Reconnecting'}</span>
          {dash?.freeOnly && <span className="badge ok" title="Paid provider calls are blocked on the server">FREE ONLY</span>}
          <div className="flex-1" />
          <select aria-label="Color theme" value={theme} onChange={(e) => setTheme(e.target.value)} style={{ width: 'auto' }}>{THEMES.map((t) => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)} theme</option>)}</select>
          <label className="flex items-center gap-1.5 text-xs muted"><input type="checkbox" checked={reduce} onChange={(e) => setReduce(e.target.checked)} />Reduce motion</label>
          <span className="text-xs muted">{user.name} · {user.role}</span>
          <button className="btn icon" aria-label="Sign out" onClick={async () => { await run(() => api('/logout', 'POST')); setToken(null); location.reload(); }}><LogOut size={16} /></button>
        </div>
        {dash?.emergencyStop && <div className="badge bad !rounded-xl !text-sm !py-2 mb-4 w-full"><OctagonX size={16} />Emergency stop is active: runs, AI calls and exports are halted.</div>}
        <button className="btn sm fixed bottom-4 left-4 z-20" style={full ? {} : { display: ['whiteboard', 'image', 'video'].includes(key) ? undefined : 'none' }} onClick={() => setFull(!full)}>{full ? <Minimize2 size={14} /> : <Maximize2 size={14} />}{full ? 'Exit full screen' : 'Full-screen workspace'}</button>
        <div className="page" key={key}><Suspense fallback={<p className="muted">Loading…</p>}><Page args={args} /></Suspense></div>
      </main>
      <Assistant />
    </div>
  );
}

function Auth({ needsSetup, onDone }: { needsSetup: boolean; onDone: (s: any) => void }) {
  const [f, setF] = useState<any>({}), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="min-h-screen grid place-items-center p-4">
      <Background off={false} theme="electric" />
      <form className="glass card w-full max-w-md space-y-3 !p-7" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setErr(''); try { const s = await api(needsSetup ? '/setup' : '/login', 'POST', f); setToken(s.token); onDone(s); } catch (x: any) { setErr(x.message); } setBusy(false); }}>
        <div className="flex items-center gap-2"><Sparkles size={22} style={{ color: 'var(--c)' }} /><h1 className="m-0 text-2xl grad-text">ARe TITAN X</h1></div>
        <p className="muted m-0">Create. Verify. Approve. Publish Responsibly.</p>
        {needsSetup && <>
          <p className="text-xs muted m-0">First run: create the owner account. The one-time code is in <code>titanx/data/SETUP_CODE.txt</code> in your workspace.</p>
          <Field label="Setup code"><input required value={f.code || ''} onChange={set('code')} autoComplete="off" /></Field>
          <Field label="Your name"><input required value={f.name || ''} onChange={set('name')} /></Field>
        </>}
        <Field label="Email"><input type="email" required value={f.email || ''} onChange={set('email')} autoComplete="username" /></Field>
        <Field label={needsSetup ? 'Password (10+ characters)' : 'Password'}><input type="password" required minLength={needsSetup ? 10 : 1} value={f.password || ''} onChange={set('password')} autoComplete={needsSetup ? 'new-password' : 'current-password'} /></Field>
        {err && <div className="badge bad !whitespace-normal">{err}</div>}
        <button className="btn primary w-full" disabled={busy}>{needsSetup ? 'Create owner account' : 'Sign in'}</button>
        {!needsSetup && <p className="text-xs muted text-center">Forgot your password? <a href="#/reset-password" className="text-[var(--c)] underline">Reset password</a></p>}
      </form>
    </div>
  );
}

function Root() {
  const [state, setState] = useState<any>({ loading: true, ownerSetup: false });
  useEffect(() => {
    (async () => {
      try {
        if (getToken()) { try { return setState(await api('/me')); } catch { setToken(null); } }
        const setup = await api('/setup');
        setState((prev: any) => ({ ...prev, ...setup }));
        // If setup already done, check if owner needs first-time password setup
        if (!setup.needsSetup) {
          try {
            const os = await api('/owner-setup-status');
            if (os.needsSetup) {
              setState((prev: any) => ({ ...prev, ownerSetup: true, needsSetup: true }));
              return;
            }
          } catch { /* owner-setup-status not available yet; continue to login */ }
        }
      } catch (e: any) { setState({ error: e.message }); }
    })();
  }, []);
  if (state.loading) return <p className="p-8">Loading…</p>;
  if (state.error) return <p className="p-8">Cannot reach the server: {state.error}</p>;
  if (state.ownerSetup) return <OwnerSetup />;
  if (!state.user) return <Auth needsSetup={state.needsSetup} onDone={setState} />;
  return <AppProvider user={state.user} perms={state.perms}><Shell /></AppProvider>;
}
createRoot(document.getElementById('root')!).render(<Root />);
