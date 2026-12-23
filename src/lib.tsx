import { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { supabase, signUp, signIn, signOut, resetPassword, updatePassword, getCurrentUser } from './supabase';

const store = (() => { try { localStorage.setItem('_t', '1'); return localStorage; } catch { const m: Record<string, string> = {}; return { getItem: (k: string) => m[k] ?? null, setItem: (k: string, v: string) => { m[k] = v; }, removeItem: (k: string) => { delete m[k]; } }; } })();
export { store };
export const getToken = () => store.getItem('titanx.token');
export const setToken = (t: string | null) => (t ? store.setItem('titanx.token', t) : store.removeItem('titanx.token'));

// Supabase auth integration (optional cloud auth, works alongside local token auth)
export const supabaseAuth = {
  signUp: (email: string, password: string, fullName?: string) => signUp(email, password, fullName),
  signIn: (email: string, password: string) => signIn(email, password),
  signOut: () => signOut(),
  resetPassword: (email: string) => resetPassword(email),
  updatePassword: (newPassword: string) => updatePassword(newPassword),
  getCurrentUser: () => getCurrentUser(),
};

export async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  const r = await fetch('/api' + path, { method, headers: { ...(getToken() ? { authorization: 'Bearer ' + getToken() } : {}), ...(body && !form ? { 'content-type': 'application/json' } : {}) }, body: body ? (form ? body : JSON.stringify(body)) : undefined });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && getToken() && path !== '/login') { setToken(null); location.reload(); }
  if (!r.ok) throw new Error(data.error || `Request failed (${r.status})`);
  return data as T;
}
export async function download(id: string, filename: string) {
  const r = await fetch(`/api/exports/${id}/download`, { headers: { authorization: 'Bearer ' + getToken() } });
  if (!r.ok) throw new Error('Download failed');
  saveBlob(await r.blob(), filename);
}
export function saveBlob(blob: Blob, filename: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export const media = (a: any) => (a ? `/media/${a.id}?t=${a.token}` : '');

type Ctx = { user: any; perms: string[]; version: number; live: boolean; can: (p: string) => boolean; toast: (m: string, bad?: boolean) => void; confirm: (m: string) => Promise<boolean>; run: (fn: () => Promise<any>, ok?: string) => Promise<any> };
export const AppCtx = createContext<Ctx>(null as any);
export const useApp = () => useContext(AppCtx);

export function AppProvider({ user, perms, children }: { user: any; perms: string[]; children: ReactNode }) {
  const [version, setVersion] = useState(0);
  const [live, setLive] = useState(false);
  const [toasts, setToasts] = useState<{ id: number; m: string; bad?: boolean }[]>([]);
  const [ask, setAsk] = useState<{ m: string; done: (v: boolean) => void } | null>(null);
  const toast = useCallback((m: string, bad?: boolean) => { const id = Math.random(); setToasts((t) => [...t.slice(-3), { id, m, bad }]); setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), bad ? 8000 : 3500); }, []);
  // Server-sent events over fetch so the bearer token stays in a header.
  useEffect(() => {
    const ac = new AbortController();
    let timer: any;
    (async () => {
      while (!ac.signal.aborted) {
        try {
          const r = await fetch('/api/events', { headers: { authorization: 'Bearer ' + getToken() }, signal: ac.signal });
          if (!r.ok || !r.body) throw new Error();
          setLive(true);
          const reader = r.body.getReader(), dec = new TextDecoder();
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (dec.decode(value).includes('data:')) { clearTimeout(timer); timer = setTimeout(() => setVersion((v) => v + 1), 120); }
          }
        } catch { /* reconnect below */ }
        setLive(false);
        await new Promise((res) => setTimeout(res, 3000));
      }
    })();
    return () => ac.abort();
  }, []);
  const run = useCallback(async (fn: () => Promise<any>, ok?: string) => {
    try { const r = await fn(); if (ok) toast(ok); setVersion((v) => v + 1); return r ?? true; }
    catch (e: any) { toast(e.message, true); return null; }
  }, [toast]);
  const value: Ctx = { user, perms, version, live, toast, run, can: (p) => perms.includes('*') || perms.includes(p), confirm: (m) => new Promise((done) => setAsk({ m, done })) };
  return (
    <AppCtx.Provider value={value}>
      {children}
      <div className="fixed top-3 right-3 z-[70] flex flex-col gap-2 max-w-sm" role="status" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`glass px-4 py-3 text-sm ${t.bad ? 'bad' : 'ok'}`} style={{ background: 'var(--bg2)' }}>{t.m}</div>)}
      </div>
      {ask && <div className="overlay" role="dialog" aria-modal="true">
        <div className="glass modal" style={{ maxWidth: 440 }}>
          <p className="mb-4">{ask.m}</p>
          <div className="flex gap-2 justify-end">
            <button className="btn" onClick={() => { ask.done(false); setAsk(null); }}>Cancel</button>
            <button className="btn primary" autoFocus onClick={() => { ask.done(true); setAsk(null); }}>Confirm</button>
          </div>
        </div>
      </div>}
    </AppCtx.Provider>
  );
}

export function useApi<T = any>(path: string | null) {
  const { version, toast } = useApp();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const last = useRef(path);
  useEffect(() => {
    if (last.current !== path) { setData(null); last.current = path; }
    if (!path) return;
    let alive = true;
    api<T>(path).then((d) => { if (alive) { setData(d); setError(''); } }).catch((e) => { if (alive) { setError(e.message); toast(e.message, true); } });
    return () => { alive = false; };
  }, [path, version, toast]);
  return { data, error };
}
