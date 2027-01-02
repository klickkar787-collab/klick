import React, { useEffect, useRef, useState } from 'react';
import { PropertyCategory, PropertyListing } from '../../types';
import { useApp } from '../../context/AppContext';

const CATEGORIES: PropertyCategory[] = [
  'Residential Property',
  'Commercial Property',
  'Industrial Property',
  'Farm House',
  'Agricultural Property',
];

type PropertyForm = Omit<PropertyListing, 'id' | 'createdAt' | 'updatedAt'>;
const EMPTY_FORM: PropertyForm = {
  title: '',
  category: 'Residential Property',
  location: '',
  plotArea: '',
  builtUpArea: '',
  askingPrice: null,
  availability: 'Available for Sale',
  imageUrl: '',
  additionalImages: [],
  description: '',
  features: [],
  isSample: false,
  isPublished: false,
};

function isValidHttpsUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.length > 2048) return false;
  try {
    const url = new URL(trimmed);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

function priceLabel(value: number | null): string {
  return value === null || !Number.isFinite(value) || value <= 0
    ? 'Price on Request'
    : new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(value);
}

export const PropertyAdminPanel: React.FC = () => {
  const { properties, propertyLoadStatus, retryPropertyLoad, addProperty, updateProperty, deleteProperty } = useApp();
  const [editing, setEditing] = useState<PropertyListing | null>(null);
  const [form, setForm] = useState<PropertyForm>(EMPTY_FORM);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [visibilityChangeId, setVisibilityChangeId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const dialogRef = useRef<HTMLFormElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const savingRef = useRef(saving);
  const mutationInFlightRef = useRef(false);
  savingRef.current = saving;

  useEffect(() => {
    if (!showForm) return undefined;
    previousFocusRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;

    const focusableSelector = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';
    const getFocusableElements = () => Array.from(
      dialogRef.current?.querySelectorAll<HTMLElement>(focusableSelector) ?? [],
    ).filter((element) => !element.hidden && element.getAttribute('aria-hidden') !== 'true');

    dialogRef.current?.querySelector<HTMLElement>('input:not([disabled]), select:not([disabled]), textarea:not([disabled])')?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (!savingRef.current) setShowForm(false);
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = getFocusableElements();
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const focusIsInsideDialog = dialogRef.current?.contains(document.activeElement) ?? false;
      if (event.shiftKey && (document.activeElement === first || !focusIsInsideDialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !focusIsInsideDialog)) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (previousFocusRef.current?.isConnected) previousFocusRef.current.focus();
    };
  }, [showForm]);

  const openNew = () => {
    if (mutationInFlightRef.current || saving || deletingId || visibilityChangeId) return;
    setEditing(null);
    setForm(EMPTY_FORM);
    setError('');
    setShowForm(true);
  };

  const openEdit = (property: PropertyListing) => {
    if (saving || deletingId || visibilityChangeId) return;
    setEditing(property);
    setForm({
      title: property.title,
      category: property.category,
      location: property.location,
      plotArea: property.plotArea || '',
      builtUpArea: property.builtUpArea || '',
      askingPrice: property.askingPrice,
      availability: 'Available for Sale',
      imageUrl: property.imageUrl || '',
      additionalImages: property.additionalImages || [],
      description: property.description || '',
      features: property.features || [],
      isSample: property.isSample === true,
      isPublished: property.isPublished === true,
    });
    setError('');
    setShowForm(true);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (mutationInFlightRef.current || saving || deletingId || visibilityChangeId) return;
    if (!form.title.trim() || !form.location.trim()) {
      setError('Title aur location required hain.');
      return;
    }
    if (!isValidHttpsUrl(form.imageUrl) || form.additionalImages.some((url) => !isValidHttpsUrl(url))) {
      setError('Property images ke liye valid HTTPS URLs use karein (max 2048 characters; URL mein username/password allowed nahi hain).');
      return;
    }
    if (form.additionalImages.length > 10) {
      setError('Maximum 10 additional image URLs allowed hain.');
      return;
    }
    if (form.features.length > 30 || form.features.some((item) => item.trim().length > 240)) {
      setError('Maximum 30 features allowed hain; har feature 240 characters tak ho sakta hai.');
      return;
    }
    if (form.plotArea.length > 120 || form.builtUpArea.length > 120) {
      setError('Plot area aur built-up area maximum 120 characters ke ho sakte hain.');
      return;
    }
    if (form.askingPrice !== null && (!Number.isFinite(form.askingPrice) || form.askingPrice < 0 || form.askingPrice > 999999999999
      || Math.abs(form.askingPrice * 100 - Math.round(form.askingPrice * 100)) > 1e-7)) {
      setError('Asking price 0 se 999,999,999,999 ke beech aur maximum 2 decimal places tak honi chahiye; blank ya 0 = Price on Request.');
      return;
    }
    mutationInFlightRef.current = true;
    savingRef.current = true;
    setSaving(true);
    setError('');
    try {
      const payload: PropertyForm = {
        ...form,
        title: form.title.trim(),
        location: form.location.trim(),
        imageUrl: form.imageUrl.trim(),
        askingPrice: form.askingPrice !== null && form.askingPrice > 0 ? form.askingPrice : null,
        additionalImages: form.additionalImages.map((item) => item.trim()).filter(Boolean),
        features: form.features.map((item) => item.trim()).filter(Boolean),
      };
      if (editing) await updateProperty({ ...editing, ...payload });
      else await addProperty(payload);
      setShowForm(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Property save nahi ho payi.');
    } finally {
      mutationInFlightRef.current = false;
      savingRef.current = false;
      setSaving(false);
    }
  };

  const remove = async (property: PropertyListing) => {
    if (mutationInFlightRef.current || saving || deletingId || visibilityChangeId) return;
    if (!window.confirm(`“${property.title}” ko permanently delete karna hai?`)) return;
    mutationInFlightRef.current = true;
    setDeletingId(property.id);
    setError('');
    try {
      await deleteProperty(property.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Property delete nahi ho payi.');
    } finally {
      mutationInFlightRef.current = false;
      setDeletingId(null);
    }
  };

  const togglePublished = async (property: PropertyListing) => {
    if (mutationInFlightRef.current || saving || visibilityChangeId || deletingId) return;
    mutationInFlightRef.current = true;
    setVisibilityChangeId(property.id);
    setError('');
    try {
      await updateProperty({ ...property, isPublished: !property.isPublished });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Property visibility update nahi ho payi.');
    } finally {
      mutationInFlightRef.current = false;
      setVisibilityChangeId(null);
    }
  };

  const setField = <K extends keyof PropertyForm>(key: K, value: PropertyForm[K]) => {
    setForm((previous) => ({ ...previous, [key]: value }));
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-slate-900">KlickKar Properties for Sale</h2>
          <p className="text-xs text-slate-500 mt-1">Five approved categories · Database-backed inventory · Public listing only after publish</p>
        </div>
        <button type="button" onClick={openNew} disabled={saving || visibilityChangeId !== null || deletingId !== null} className="px-4 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed">Add Property</button>
      </div>

      {error && !showForm && <div role="alert" className="p-3 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs">{error}</div>}
      {propertyLoadStatus === 'loading' && <p role="status" className="text-xs text-slate-500">Database se property inventory load ho rahi hai…</p>}
      {propertyLoadStatus === 'error' && (
        <div role="alert" className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-amber-50 text-amber-900 border border-amber-200 text-xs">
          <span>Property inventory load nahi ho payi. Database migration pending ho sakti hai ya service temporarily unavailable hai. Existing listings ko empty assume na karein.</span>
          <button type="button" onClick={retryPropertyLoad} className="shrink-0 px-3 py-2 rounded-lg bg-white border border-amber-300 font-bold">Retry</button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {properties.map((property) => (
          <article key={property.id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            {property.imageUrl ? <img src={property.imageUrl} alt={`${property.title} property`} className="w-full h-40 object-cover" loading="lazy" /> : <div className="h-40 bg-slate-100 flex items-center justify-center text-slate-400 text-xs">No property image</div>}
            <div className="p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wide text-rose-700">{property.category}</span>
                <span className={`text-[10px] font-bold px-2 py-1 rounded-full ${property.isPublished ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>{property.isPublished ? 'Published' : 'Draft'}</span>
              </div>
              <h3 className="font-bold text-slate-900">{property.title}</h3>
              <p className="text-xs text-slate-500">{property.location}</p>
              <p className="text-sm font-black text-slate-900">{priceLabel(property.askingPrice)}</p>
              {property.isSample && <p className="text-[10px] text-amber-800 font-semibold">Demo Showcase / Reference Architecture</p>}
              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => openEdit(property)} aria-label={`Edit property ${property.title}`} disabled={saving || visibilityChangeId !== null || deletingId !== null} className="flex-1 px-3 py-2 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed">Edit</button>
                <button
                  type="button"
                  onClick={() => void togglePublished(property)}
                  disabled={saving || visibilityChangeId !== null || deletingId !== null}
                  aria-label={property.isPublished ? `Unpublish ${property.title}` : `Publish ${property.title}`}
                  className="flex-1 px-3 py-2 rounded-lg bg-blue-50 text-blue-700 text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {visibilityChangeId === property.id ? 'Updating…' : property.isPublished ? 'Unpublish' : 'Publish'}
                </button>
                <button type="button" onClick={() => remove(property)} aria-label={`Delete property ${property.title}`} disabled={saving || deletingId !== null || visibilityChangeId !== null} className="px-3 py-2 rounded-lg bg-rose-50 text-rose-700 text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed">{deletingId === property.id ? 'Deleting…' : 'Delete'}</button>
              </div>
            </div>
          </article>
        ))}
      </div>

      {propertyLoadStatus === 'loaded' && properties.length === 0 && <div className="p-8 rounded-2xl border border-dashed border-slate-300 text-center text-sm text-slate-500">Abhi database mein koi property listing nahi hai. Verified listing details add karne ke baad publish karein.</div>}

      {showForm && (
        <div role="dialog" aria-modal="true" aria-labelledby="property-admin-form-title" className="fixed inset-0 z-[100] bg-slate-950/70 p-3 sm:p-6 overflow-y-auto flex items-start justify-center">
          <form ref={dialogRef} onSubmit={submit} className="w-full max-w-3xl bg-white rounded-2xl shadow-2xl p-5 sm:p-7 space-y-4 my-4">
            <div className="flex items-center justify-between">
              <h3 id="property-admin-form-title" className="text-lg font-black text-slate-900">{editing ? 'Edit Property' : 'Add Property'}</h3>
              <button type="button" aria-label="Close property editor" onClick={() => setShowForm(false)} disabled={saving} className="text-sm text-slate-500 font-bold disabled:opacity-50 disabled:cursor-not-allowed">Close</button>
            </div>
            {error && <div role="alert" className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs">{error}</div>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-xs font-bold text-slate-700">Property title *
                <input required autoComplete="off" maxLength={180} value={form.title} onChange={(e) => setField('title', e.target.value)} className="mt-1 w-full border rounded-lg p-2.5 font-normal" />
              </label>
              <label className="text-xs font-bold text-slate-700">Category *
                <select value={form.category} onChange={(e) => setField('category', e.target.value as PropertyCategory)} className="mt-1 w-full border rounded-lg p-2.5 font-normal">
                  {CATEGORIES.map((category) => <option key={category}>{category}</option>)}
                </select>
              </label>
              <label className="text-xs font-bold text-slate-700 sm:col-span-2">Location *
                <input required autoComplete="address-level2" maxLength={240} value={form.location} onChange={(e) => setField('location', e.target.value)} className="mt-1 w-full border rounded-lg p-2.5 font-normal" placeholder="Sector / City / District" />
              </label>
              <label className="text-xs font-bold text-slate-700">Plot area
                <input maxLength={120} value={form.plotArea} onChange={(e) => setField('plotArea', e.target.value)} className="mt-1 w-full border rounded-lg p-2.5 font-normal" placeholder="e.g. 500 sq yd" />
              </label>
              <label className="text-xs font-bold text-slate-700">Built-up area
                <input maxLength={120} value={form.builtUpArea} onChange={(e) => setField('builtUpArea', e.target.value)} className="mt-1 w-full border rounded-lg p-2.5 font-normal" placeholder="e.g. 2,000 sq ft" />
              </label>
              <label className="text-xs font-bold text-slate-700">Asking price (₹)
                <input type="number" inputMode="decimal" min="0" max="999999999999" step="0.01" value={form.askingPrice ?? ''} onChange={(e) => setField('askingPrice', e.target.value === '' ? null : Number(e.target.value))} className="mt-1 w-full border rounded-lg p-2.5 font-normal" placeholder="Blank / 0 = Price on Request" aria-describedby="property-price-help" />
                <span id="property-price-help" className="mt-1 block text-[11px] font-normal text-slate-500">Leave blank or enter 0 to display “Price on Request” on the public listing.</span>
              </label>
              <label className="text-xs font-bold text-slate-700">Availability
                <input readOnly value="Available for Sale" className="mt-1 w-full border rounded-lg p-2.5 bg-slate-50 font-normal" />
              </label>
              <label className="text-xs font-bold text-slate-700 sm:col-span-2">Primary image URL (HTTPS)
                <input type="url" maxLength={2048} value={form.imageUrl} onChange={(e) => setField('imageUrl', e.target.value)} className="mt-1 w-full border rounded-lg p-2.5 font-normal" placeholder="https://..." />
              </label>
              <label className="text-xs font-bold text-slate-700 sm:col-span-2">Additional image URLs (one HTTPS URL per line, max 10)
                <textarea rows={3} maxLength={20489} value={form.additionalImages.join('\n')} onChange={(e) => setField('additionalImages', e.target.value.split('\n').map((item) => item.trim()).filter(Boolean))} className="mt-1 w-full border rounded-lg p-2.5 font-normal" />
              </label>
              <label className="text-xs font-bold text-slate-700 sm:col-span-2">Description
                <textarea rows={4} maxLength={12000} value={form.description} onChange={(e) => setField('description', e.target.value)} className="mt-1 w-full border rounded-lg p-2.5 font-normal" />
              </label>
              <label className="text-xs font-bold text-slate-700 sm:col-span-2">Features (one per line)
                <textarea rows={3} maxLength={7229} value={form.features.join('\n')} onChange={(e) => setField('features', e.target.value.split('\n').map((item) => item.trim()).filter(Boolean))} className="mt-1 w-full border rounded-lg p-2.5 font-normal" />
              </label>
            </div>
            <div className="flex flex-wrap gap-5 text-xs font-semibold text-slate-700">
              <label className="flex items-center gap-2"><input type="checkbox" checked={form.isSample} onChange={(e) => setField('isSample', e.target.checked)} /> Demo showcase label</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={form.isPublished} onChange={(e) => setField('isPublished', e.target.checked)} /> Publish on public website</label>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t">
              <button type="button" onClick={() => setShowForm(false)} disabled={saving} className="px-4 py-2 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed">Cancel</button>
              <button type="submit" disabled={saving} className="px-5 py-2 rounded-lg bg-rose-600 text-white text-xs font-bold disabled:opacity-50">{saving ? 'Saving…' : editing ? 'Save Changes' : 'Create Property'}</button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
