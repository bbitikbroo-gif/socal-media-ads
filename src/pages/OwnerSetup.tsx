import { useEffect, useState } from 'react';
import { Lock, Key, Mail, LogIn } from 'lucide-react';
import { api, setToken } from '../lib';
import { Badge, Card, Field, PageHead } from '../ui';

export function OwnerSetup() {
  const [status, setStatus] = useState<{ needsSetup: boolean; hasToken: boolean; email?: string; role?: string } | null>(null);
  const [token, setTokenVal] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false);

  const checkStatus = async () => {
    try {
      const s = await api('/owner-setup-status');
      setStatus(s);
      setChecked(true);
    } catch (x: any) {
      setErr('Cannot reach the server: ' + (x.message || 'unknown error'));
      setChecked(true);
    }
  };

  useEffect(() => {
    checkStatus();
  }, []);

  const strength = (pw: string) => {
    let score = 0;
    if (pw.length >= 10) score++;
    if (/[A-Z]/.test(pw)) score++;
    if (/[a-z]/.test(pw)) score++;
    if (/[0-9]/.test(pw)) score++;
    if (/[^A-Za-z0-9]/.test(pw)) score++;
    return score;
  };

  const strengthLabel = (s: number) => {
    if (s <= 1) return 'Very weak';
    if (s === 2) return 'Weak';
    if (s === 3) return 'Fair';
    if (s === 4) return 'Good';
    return 'Strong';
  };

  const strengthColor = (s: number) => {
    if (s <= 1) return 'bad';
    if (s === 2) return 'bad';
    if (s === 3) return 'warn';
    if (s === 4) return 'ok';
    return 'ok';
  };

  const submit = async (e: any) => {
    e.preventDefault();
    setErr('');
    if (!token) { setErr('Setup token is required'); return; }
    if (!password) { setErr('Password is required'); return; }
    if (password !== confirmPassword) { setErr('Passwords do not match'); return; }
    const errs: string[] = [];
    if (password.length < 10) errs.push('at least 10 characters');
    if (!/[A-Z]/.test(password)) errs.push('one uppercase letter');
    if (!/[a-z]/.test(password)) errs.push('one lowercase letter');
    if (!/[0-9]/.test(password)) errs.push('one number');
    if (!/[^A-Za-z0-9]/.test(password)) errs.push('one special character');
    if (errs.length) { setErr('Password must contain: ' + errs.join(', ')); return; }

    setBusy(true);
    try {
      const s = await api('/owner-setup-password', 'POST', { token, password, confirmPassword });
      setToken(s.token);
      window.location.href = '#/dashboard';
    } catch (x: any) { setErr(x.message || 'Failed to set password'); }
    finally { setBusy(false); }
  };

  if (!checked) {
    return (
      <div className="min-h-screen grid place-items-center p-4">
        <div className="glass card p-8 text-center">
          <Lock size={32} style={{ color: 'var(--c)' }} />
          <h1 className="m-0 text-2xl grad-text">Owner Setup</h1>
          <p className="muted m-0 mt-2">Initializing owner authentication…</p>
        </div>
      </div>
    );
  }

  if (status && !status.needsSetup) {
    return (
      <div className="min-h-screen grid place-items-center p-4">
        <Card className="glass card w-full max-w-md space-y-3 !p-7">
          <div className="flex items-center gap-2"><Key size={22} style={{ color: 'var(--c)' }} /><h1 className="m-0 text-2xl grad-text">Owner Setup</h1></div>
          <p className="muted m-0">Owner password is already set. You can sign in below.</p>
          <p className="text-xs muted text-center">
            Email: <span className="text-[var(--c)] underline">{status.email}</span> &bull; Role: <b>{status.role}</b>
          </p>
          <button className="btn primary w-full" onClick={() => { window.location.href = '#/login'; }}>Go to Sign In</button>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen grid place-items-center p-4">
      <Card className="glass card w-full max-w-md space-y-3 !p-7">
        <div className="flex items-center gap-2"><Lock size={22} style={{ color: 'var(--c)' }} /><h1 className="m-0 text-2xl grad-text">Owner Password Setup</h1></div>
        <p className="muted m-0">Set your first-time owner password. This is a one-time setup — the setup token will be invalidated after use.</p>
        <p className="text-xs muted"><b>Setup token:</b> {token || 'Enter your one-time token'}</p>
        <form onSubmit={submit} className="space-y-3">
          <Field label="Setup token"><input required value={token} onChange={(e) => setTokenVal(e.target.value)} autoComplete="off" /></Field>
          <Field label="New password"><input type="password" required minLength={10} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" /></Field>
          {password && (
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Badge s={strengthColor(strength(password))}>{strengthLabel(strength(password))} ({strength(password)}/5)</Badge>
              </div>
              <div className="w-full bg-[var(--line)] rounded-full h-1.5">
                <div className={`bg-[var(--c)] rounded-full h-1.5 transition-all duration-300`} style={{ width: `${strength(password) * 20}%` }} />
              </div>
              <p className="text-xs muted">Use 10+ characters with uppercase, lowercase, number, and special character.</p>
            </div>
          )}
          <Field label="Confirm password"><input type="password" required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" /></Field>
          {err && <div className="badge bad !whitespace-normal">{err}</div>}
          <button className="btn primary w-full" disabled={busy}>{busy ? 'Setting password…' : 'Set Owner Password'}</button>
        </form>
        <p className="text-xs muted text-center">
          Already have a password? <a href="#/login" className="text-[var(--c)] underline">Sign in</a>
        </p>
      </Card>
    </div>
  );
}

