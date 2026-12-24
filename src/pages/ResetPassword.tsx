import { useState } from 'react';
import { Mail, Lock, LogIn, ShieldAlert } from 'lucide-react';
import { api } from '../lib';
import { Card, PageHead, Field } from '../ui';

export function ResetPassword() {
  const [step, setStep] = useState<'request' | 'reset' | 'done'>('request');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);

  const strength = (pw: string) => {
    let score = 0;
    if (pw.length >= 10) score++;
    if (/[A-Z]/.test(pw)) score++;
    if (/[a-z]/.test(pw)) score++;
    if (/[0-9]/.test(pw)) score++;
    if (/[^A-Za-z0-9]/.test(pw)) score++;
    return score;
  };

  const requestReset = async (e: any) => {
    e.preventDefault();
    setErr(''); setOk(''); setBusy(true);
    try {
      // SMTP is not configured — email delivery is unavailable.
      // The user must contact an administrator to receive a reset token out-of-band.
      setOk('Reset request received. Please contact an administrator to receive a one-time reset token.');
      setStep('reset');
    } catch (x: any) { setErr(x.message || 'Failed to process reset request'); }
    finally { setBusy(false); }
  };

  const completeReset = async (e: any) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    if (newPassword !== confirmPassword) { setErr('Passwords do not match'); setBusy(false); return; }
    const errs: string[] = [];
    if (newPassword.length < 10) errs.push('at least 10 characters');
    if (!/[A-Z]/.test(newPassword)) errs.push('one uppercase letter');
    if (!/[a-z]/.test(newPassword)) errs.push('one lowercase letter');
    if (!/[0-9]/.test(newPassword)) errs.push('one number');
    if (!/[^A-Za-z0-9]/.test(newPassword)) errs.push('one special character');
    if (errs.length) { setErr('Password must contain: ' + errs.join(', ')); setBusy(false); return; }
    try {
      await api('/auth/reset-password', 'POST', { token, password: newPassword, confirmPassword });
      setOk('Password reset successfully. You can now sign in with your new password.');
      setStep('done');
    } catch (x: any) { setErr(x.message || 'Failed to reset password'); }
    finally { setBusy(false); }
  };

  if (step === 'done') {
    return (
      <div className="min-h-screen grid place-items-center p-4">
        <Card className="glass card w-full max-w-md space-y-3 !p-7">
          <div className="flex items-center gap-2"><Lock size={22} style={{ color: 'var(--c)' }} /><h1 className="m-0 text-2xl grad-text">Password Reset</h1></div>
          <p className="muted m-0">Your password has been reset successfully.</p>
          <button className="btn primary w-full" onClick={() => { window.location.href = '#/login'; }}>Go to Sign In</button>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen grid place-items-center p-4">
      <Card className="glass card w-full max-w-md space-y-3 !p-7">
        <div className="flex items-center gap-2"><ShieldAlert size={22} style={{ color: 'var(--c)' }} /><h1 className="m-0 text-2xl grad-text">Password Reset</h1></div>
        {step === 'request' && (
          <>
            <p className="muted m-0">Enter your email address. An administrator will provide you with a one-time reset token.</p>
            <form onSubmit={requestReset} className="space-y-3">
              <Field label="Email"><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></Field>
              {err && <div className="badge bad !whitespace-normal">{err}</div>}
              {ok && <div className="badge ok !whitespace-normal">{ok}</div>}
              <button className="btn primary w-full" disabled={busy}>{busy ? 'Requesting…' : 'Request Reset Token'}</button>
              <p className="text-xs muted text-center">Remember your password? <a href="#/login" className="text-[var(--c)] underline">Sign in</a></p>
            </form>
          </>
        )}
        {step === 'reset' && (
          <>
            <p className="muted m-0">Enter the reset token you received from an administrator and your new password.</p>
            <form onSubmit={completeReset} className="space-y-3">
              <Field label="Reset token"><input required value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" /></Field>
              <Field label="New password"><input type="password" required minLength={10} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" /></Field>
              {newPassword && (
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className={`text-xs ${strength(newPassword) >= 4 ? 'text-green-600' : strength(newPassword) >= 2 ? 'text-amber-600' : 'text-red-600'}`}>
                      Password strength: {strength(newPassword)}/5
                    </span>
                  </div>
                  <div className="w-full bg-[var(--line)] rounded-full h-1.5">
                    <div className={`bg-[var(--c)] rounded-full h-1.5 transition-all duration-300`} style={{ width: `${strength(newPassword) * 20}%` }} />
                  </div>
                  <p className="text-xs muted">Use 10+ characters with uppercase, lowercase, number, and special character.</p>
                </div>
              )}
              <Field label="Confirm password"><input type="password" required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" /></Field>
              {err && <div className="badge bad !whitespace-normal">{err}</div>}
              {ok && <div className="badge ok !whitespace-normal">{ok}</div>}
              <button className="btn primary w-full" disabled={busy}>{busy ? 'Resetting…' : 'Reset Password'}</button>
              <p className="text-xs muted text-center">Already have a new password? <a href="#/login" className="text-[var(--c)] underline">Sign in</a></p>
            </form>
          </>
        )}
      </Card>
    </div>
  );
}
