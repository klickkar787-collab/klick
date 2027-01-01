import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { ProfileAvatarPreset } from '../../types';
import { UserRound, X, Save, Camera } from 'lucide-react';

const AVATAR_OPTIONS: Array<{
  value: ProfileAvatarPreset;
  label: string;
  description: string;
}> = [
  { value: 'male', label: 'Male avatar', description: 'Illustrated male character' },
  { value: 'female', label: 'Female avatar', description: 'Illustrated female character' },
  { value: 'neutral', label: 'Neutral avatar', description: 'Illustrated neutral character' },
];

const avatarAsset = (preset?: ProfileAvatarPreset) =>
  `/assets/avatars/${preset || 'neutral'}.svg`;

export const ProfileSettings: React.FC = () => {
  const { currentUser, updateOwnProfile } = useApp();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [avatarPreset, setAvatarPreset] = useState<ProfileAvatarPreset>('neutral');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (!open || !currentUser) return;
    setName(currentUser.name || '');
    setPhone(currentUser.phone || '');
    setCompanyName(currentUser.companyName || '');
    setAvatarPreset(currentUser.avatarPreset || 'neutral');
    setError('');
    setSuccess('');
  }, [open, currentUser?.id]);

  if (!currentUser || (currentUser.role !== 'customer' && currentUser.role !== 'provider')) return null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await updateOwnProfile({
        name,
        phone,
        companyName,
        ...(avatarPreset !== (currentUser.avatarPreset || 'neutral') ? { avatarPreset } : {}),
      });
      setSuccess('Profile updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-white/20"
      >
        <span className="h-8 w-8 overflow-hidden rounded-full border border-white/40 bg-white/90">
          <img src={avatarAsset(currentUser.avatarPreset)} alt="" className="h-full w-full object-cover" />
        </span>
        <UserRound className="h-4 w-4" />
        Edit Profile
      </button>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-slate-950/60 p-3 sm:p-6" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !saving) setOpen(false);
        }}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="kk-profile-title"
            className="my-auto flex max-h-[calc(100dvh-1.5rem)] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white p-5 shadow-2xl sm:max-h-[calc(100dvh-3rem)] sm:p-7"
          >
            <div className="mb-5 flex shrink-0 items-start justify-between gap-4">
              <div>
                <h2 id="kk-profile-title" className="text-xl font-black text-slate-900">Profile Settings</h2>
                <p className="mt-1 text-sm text-slate-500">Update your account details and avatar.</p>
              </div>
              <button type="button" aria-label="Close profile settings" disabled={saving} onClick={() => setOpen(false)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col"> 
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pr-1">
              <div>
                <label htmlFor="kk-profile-name" className="mb-1.5 block text-sm font-semibold text-slate-700">Full name</label>
                <input id="kk-profile-name" value={name} onChange={(event) => setName(event.target.value)} required maxLength={160} autoComplete="name" className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
              </div>
              <div>
                <label htmlFor="kk-profile-email" className="mb-1.5 block text-sm font-semibold text-slate-700">Login email</label>
                <input id="kk-profile-email" value={currentUser.email} readOnly aria-readonly="true" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-500" />
                <p className="mt-1 text-xs text-slate-500">Email changes are handled through account verification.</p>
              </div>
              <div>
                <label htmlFor="kk-profile-phone" className="mb-1.5 block text-sm font-semibold text-slate-700">Mobile number</label>
                <input id="kk-profile-phone" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} required maxLength={40} autoComplete="tel" placeholder="+91 98765 43210" className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
              </div>
              <div>
                <label htmlFor="kk-profile-company" className="mb-1.5 block text-sm font-semibold text-slate-700">Company / Organisation (optional)</label>
                <input id="kk-profile-company" value={companyName} onChange={(event) => setCompanyName(event.target.value)} maxLength={160} autoComplete="organization" className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
              </div>

              <fieldset>
                <legend className="mb-2 text-sm font-semibold text-slate-700">Choose an avatar style</legend>
                <p className="mb-3 text-xs text-slate-500">This changes only the illustration, not your gender or account details.</p>
                <div className="grid grid-cols-3 gap-2">
                  {AVATAR_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      disabled={saving}
                      aria-pressed={avatarPreset === option.value}
                      onClick={() => setAvatarPreset(option.value)}
                      className={`rounded-xl border p-2 text-center transition focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60 ${avatarPreset === option.value ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600' : 'border-slate-200 hover:border-slate-400'}`}
                    >
                      <img src={avatarAsset(option.value)} alt="" className="mx-auto mb-2 h-16 w-16 rounded-full object-cover" />
                      <span className="block text-xs font-bold text-slate-800">{option.label}</span>
                      <span className="mt-0.5 block text-[10px] leading-snug text-slate-500">{option.description}</span>
                      {avatarPreset === option.value && <span className="mt-1 block text-[10px] font-bold text-blue-700">Selected</span>}
                    </button>
                  ))}
                </div>
              </fieldset>

              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                  <Camera className="h-4 w-4" />
                  Use your own photo
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">Photo upload is not enabled yet because secure persistent profile-image storage is not configured. Your selected avatar works without uploading a photo.</p>
              </div>

              {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
              {success && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{success}</p>}
              </div>
              <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-slate-100 bg-white pt-4 sm:flex-row sm:justify-end">
                <button type="button" disabled={saving} onClick={() => setOpen(false)} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Close</button>
                <button type="submit" disabled={saving} className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60">
                  <Save className="h-4 w-4" /> {saving ? 'Saving…' : 'Save Profile'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
};
