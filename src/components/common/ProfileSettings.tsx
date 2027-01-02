import React, { useEffect, useRef, useState } from 'react';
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
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoRevision, setPhotoRevision] = useState(0);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const avatarImageUrl = currentUser?.avatarUrl
    ? `${currentUser.avatarUrl}?v=${photoRevision}`
    : avatarAsset(currentUser?.avatarPreset);

  useEffect(() => {
    if (!open || !currentUser) return;
    setName(currentUser.name || '');
    setPhone(currentUser.phone || '');
    setCompanyName(currentUser.companyName || '');
    setAvatarPreset(currentUser.avatarPreset || 'neutral');
    setError('');
    setSuccess('');
    setPhotoRevision((revision) => revision + 1);
  }, [open, currentUser?.id]);

  if (!currentUser || (currentUser.role !== 'customer' && currentUser.role !== 'provider')) return null;

  const handlePhotoSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    const supportedTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
    if (!supportedTypes.has(file.type)) {
      setError('Choose a JPG, PNG, or WebP image.');
      input.value = '';
      return;
    }
    if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
      setError('Profile photos must be 5 MB or smaller.');
      input.value = '';
      return;
    }

    setUploadingPhoto(true);
    setError('');
    setSuccess('');
    try {
      const response = await fetch('/api/auth/profile/avatar', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': file.type },
        body: file,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload?.success !== true) {
        throw new Error(payload?.error || 'Profile photo upload failed. Please try again.');
      }
      setPhotoRevision(Date.now());
      setSuccess('Profile photo updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload profile photo.');
    } finally {
      setUploadingPhoto(false);
      input.value = '';
    }
  };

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
          <img src={avatarImageUrl} alt="" className="h-full w-full object-cover" />
        </span>
        <UserRound className="h-4 w-4" />
        Edit Profile
      </button>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-slate-950/60 p-2" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !saving) setOpen(false);
        }}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="kk-profile-title"
            className="kk-profile-settings-dialog my-auto flex translate-y-[0.5in] max-h-[min(74dvh,38rem)] w-full max-w-sm flex-col overflow-hidden rounded-xl bg-white p-3 shadow-2xl"
          >
            <div className="mb-2 flex shrink-0 items-start justify-between gap-2">
              <div>
                <h2 id="kk-profile-title" className="text-base font-black text-slate-900">Profile Settings</h2>
                <p className="text-[11px] text-slate-500">Update your account details and avatar.</p>
              </div>
              <button type="button" aria-label="Close profile settings" disabled={saving} onClick={() => setOpen(false)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pr-1">
              <div>
                <label htmlFor="kk-profile-name" className="mb-1 block text-xs font-semibold text-slate-700">Full name</label>
                <input id="kk-profile-name" value={name} onChange={(event) => setName(event.target.value)} required maxLength={160} autoComplete="name" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
              </div>
              <div>
                <label htmlFor="kk-profile-email" className="mb-1 block text-xs font-semibold text-slate-700">Login email</label>
                <input id="kk-profile-email" value={currentUser.email} readOnly aria-readonly="true" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-sm text-slate-500" />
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
                <legend className="mb-1 text-xs font-semibold text-slate-700">Choose an avatar style</legend>
                <p className="mb-1.5 text-[11px] text-slate-500">This changes only the illustration, not your gender or account details.</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {AVATAR_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      disabled={saving}
                      aria-pressed={avatarPreset === option.value}
                      onClick={() => setAvatarPreset(option.value)}
                      className={`rounded-lg border p-1 text-center transition focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60 ${avatarPreset === option.value ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600' : 'border-slate-200 hover:border-slate-400'}`}
                    >
                      <img src={avatarAsset(option.value)} alt="" className="mx-auto mb-0.5 h-9 w-9 rounded-full object-cover" />
                      <span className="block text-xs font-bold text-slate-800">{option.label}</span>
                      
                      {avatarPreset === option.value && <span className="mt-1 block text-[10px] font-bold text-blue-700">Selected</span>}
                    </button>
                  ))}
                </div>
              </fieldset>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                  <Camera className="h-4 w-4 text-slate-700" />
                  Use your own photo
                </div>
                <div className="mt-2 flex items-center gap-3">
                  <img src={avatarImageUrl} alt="Current profile photo" className="h-14 w-14 shrink-0 rounded-full border border-slate-300 bg-white object-cover" />
                  <div className="min-w-0">
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      aria-label="Choose a profile photo"
                      className="sr-only"
                      onChange={handlePhotoSelected}
                      disabled={saving || uploadingPhoto}
                    />
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      disabled={saving || uploadingPhoto}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {uploadingPhoto ? 'Uploading…' : 'Choose photo'}
                    </button>
                    <p className="mt-1 text-[11px] leading-snug text-slate-600">JPG, PNG or WebP · Maximum 5 MB</p>
                  </div>
                </div>
                <p className="mt-2 text-[11px] leading-snug text-slate-600">Your photo is stored privately and shown only when you are signed in.</p>
              </div>

              {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
              {success && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{success}</p>}
              </div>
              <div className="flex shrink-0 flex-row justify-end gap-2 border-t border-slate-100 bg-white pt-2">
                <button type="button" disabled={saving} onClick={() => setOpen(false)} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Close</button>
                <button type="submit" disabled={saving || uploadingPhoto} className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60">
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
