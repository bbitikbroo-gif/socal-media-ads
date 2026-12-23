import { useState } from 'react';
import { Mail, Lock, LogIn } from 'lucide-react';
import { api, supabaseAuth } from '../lib';
import { Card, PageHead, Field } from '../ui';

export function ResetPassword() {
  const [step, setStep] = useState<'request' | 'reset' | 'done'>('request');
  const [email, setEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);

  const requestReset = async (e: any) => {
    e.preventDefault();
    setErr(''); setOk(''); setBusy(true);
    try {
      await supabaseAuth.resetPassword(email);
      setOk('If an account exists for this email, a password reset link has been sent. Check your inbox.');
      setStep('done');
    } catch (x: any) { setErr(x.message || 'Failed to send reset email'); }
    finally { setBusy(false); }
  };

  const completeReset = async (e: any) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      await supabaseAuth.updatePassword(newPassword);
      setOk('Password reset successfully. You can now sign in with your new password.');
      setStep('done');
    } catch (x: any) { setErr(x.message || 'Failed to reset password'); }
    finally { setBusy(false); }
  };

  if (step === 'done') {
    return (
      <PageHead title="Password Reset" sub="Your password has been reset successfully." />
    );
  }

  return (
    <div className="min-h-screen grid place-items-center p-4">
      <Card className="glass card w-full max-w-md space-y-3 !p-7">
        <div className="flex items-center gap-2"><Mail size={22} style={{ color: 'var(--c)' }} /><h1 className="m-0 text-2xl grad-text">Password Reset</h1></div>
        <p className="muted m-0">Enter your email address and we’ll send you a link to reset your password.</p>
        {step === 'request' && (
          <form onSubmit={requestReset} className="space-y-3">
            <Field label="Email"><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></Field>
            {err && <div className="badge bad !whitespace-normal">{err}</div>}
            {ok && <div className="badge ok !whitespace-normal">{ok}</div>}
            <button className="btn primary w-full" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
            <p className="text-xs muted text-center">Remember your password? <a href="#/login" className="text-[var(--c)] underline">Sign in</a></p>
          </form>
        )}
        {step === 'reset' && (
          <form onSubmit={completeReset} className="space-y-3">
            <Field label="New password"><input type="password" required minLength={10} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" /></Field>
            {err && <div className="badge bad !whitespace-normal">{err}</div>}
            {ok && <div className="badge ok !whitespace-normal">{ok}</div>}
            <button className="btn primary w-full" disabled={busy}>{busy ? 'Resetting…' : 'Reset password'}</button>
            <p className="text-xs muted text-center">Already have a new password? <a href="#/login" className="text-[var(--c)] underline">Sign in</a></p>
          </form>
        )}
      </Card>
    </div>
  );
}
