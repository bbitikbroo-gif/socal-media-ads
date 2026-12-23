import { useState } from 'react';
import { User, Mail, Shield, Upload } from 'lucide-react';
import { api, media, useApp } from '../lib';
import { supabase } from '../supabase';
import { Card, PageHead, Field, Badge } from '../ui';

export function Profile() {
  const { user, perms, run, toast } = useApp();
  const [name, setName] = useState(user?.name || '');
  const [bio, setBio] = useState('');
  const [avatar, setAvatar] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const saveProfile = async (e: any) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const r = await run(() => api('/users/' + user.id, 'PUT', { name }), 'Profile updated');
      if (r) toast('Profile saved');
    } catch (x: any) { setErr(x.message || 'Failed to save profile'); }
    finally { setBusy(false); }
  };

  const uploadAvatar = async (file: File) => {
    if (!file.type.startsWith('image/')) { setErr('Only image files are allowed.'); return; }
    if (file.size > 5 * 1024 * 1024) { setErr('Image must be under 5 MB.'); return; }
    setBusy(true); setErr('');
    try {
      const path = `avatars/${user.id}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9.-]/g, '_')}`;
      const { error } = await supabase.storage.from('media').upload(path, file, { cacheControl: '3600', upsert: false });
      if (error) throw new Error(error.message);
      const { data } = supabase.storage.from('media').getPublicUrl(path);
      await run(() => api('/users/' + user.id, 'PUT', { name, avatar_url: data.publicUrl }), 'Avatar updated');
      toast('Avatar updated');
      setAvatar(data.publicUrl);
    } catch (x: any) { setErr(x.message || 'Failed to upload avatar'); }
    finally { setBusy(false); }
  };

  return (
    <div className="max-w-2xl mx-auto p-4">
      <PageHead title="Profile" sub="Manage your account details and avatar." />
      <div className="grid gap-4 lg:grid-cols-4">
        <div className="lg:col-span-1">
          <Card title="Avatar">
            <div className="flex flex-col items-center gap-3 pt-4">
              <div className="relative">
                <img src={avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${user?.email || user?.id}`} alt="Avatar" className="w-32 h-32 rounded-full object-cover border border-[var(--line)]" />
                {avatar && <button className="absolute bottom-1 right-1 bg-[var(--c)] text-white rounded-full p-1" title="Remove avatar" onClick={async () => { await run(() => api('/users/' + user.id, 'PUT', { avatar_url: null }), 'Avatar removed'); setAvatar(null); }}>✕</button>}
              </div>
              <input type="file" accept="image/*" className="block w-full text-sm text-muted file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-[var(--c)] file:text-white hover:file:bg-[var(--b)]" onChange={(e) => e.target.files?.[0] && uploadAvatar(e.target.files[0])} />
            </div>
          </Card>
        </div>
        <div className="lg:col-span-3">
          <Card title="Account details">
            <form onSubmit={saveProfile} className="space-y-3 pt-2">
              <Field label="Name"><input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
              <Field label="Email"><input type="email" required disabled value={user?.email || ''} /></Field>
              <Field label="Role"><select disabled value={user?.role || ''}><option>{user?.role}</option></select></Field>
              <Field label="Permissions"><input disabled value={perms.join(', ')} className="!w-full" /></Field>
              <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save name'}</button>
              {err && <div className="badge bad !whitespace-normal">{err}</div>}
            </form>
          </Card>
          <Card title="Security">
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <div><span className="muted block text-xs">Account status</span><Badge s={user?.active ? 'ok' : 'bad'}>{user?.active ? 'Active' : 'Suspended'}</Badge></div>
              </div>
              <div className="flex items-center justify-between">
                <div><span className="muted block text-xs">Auth method</span><span className="muted">Local (server-managed)</span></div>
              </div>
              <p className="muted text-xs mt-3">To change your password, use <a href="#/reset-password" className="text-[var(--c)] underline">Forgot password</a> on the sign-in page.</p>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
