import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PropertyCategory, PropertyListing } from '../../types';
import { useApp } from '../../context/AppContext';
import { formatPropertyPrice } from '../../utils/propertyPrice';
import { sortPropertyListings, type PropertySortOrder } from '../../utils/propertySorting';
import { INITIAL_PROPERTY_CATEGORY_CONTENT } from '../../data/propertyCategoryContent';
import { getCredentialFreeHttpsImageUrl } from '../../utils/safeImageUrl';
import { ManagedPageContentView } from './ManagedPageContent';

const NCR_AREAS = [
  { label: 'Noida Sector 62', value: 'Sector 62' },
  { label: 'Sector 150', value: 'Sector 150' },
  { label: 'Greater Noida West', value: 'Greater Noida West' },
  { label: 'Ecotech Industrial Area', value: 'Ecotech' },
  { label: 'Yamuna Expressway', value: 'Yamuna Expressway' },
];


const CATEGORIES: Array<{ value: 'all' | PropertyCategory; label: string }> = [
  { value: 'all', label: 'All Properties for Sale' },
  { value: 'Residential Property', label: 'Residential' },
  { value: 'Commercial Property', label: 'Commercial' },
  { value: 'Industrial Property', label: 'Industrial' },
  { value: 'Farm House', label: 'Farm House' },
  { value: 'Agricultural Property', label: 'Agricultural' },
];

export const PropertyPage: React.FC = () => {
  const { properties, propertyLoadStatus, retryPropertyLoad, setActiveNav, siteContent } = useApp();
  const propertyCategoryContent = siteContent.propertyCategories ?? INITIAL_PROPERTY_CATEGORY_CONTENT;
  const managedPage = siteContent.managedPages?.property;
  const propertyHeroImage = getCredentialFreeHttpsImageUrl(managedPage?.heroImageUrl ?? '');
  const [category, setCategory] = useState<'all' | PropertyCategory>('all');
  const [search, setSearch] = useState('');
  const [area, setArea] = useState('');
  const [sortOrder, setSortOrder] = useState<PropertySortOrder>('default');
  const [selected, setSelected] = useState<PropertyListing | null>(null);
  const [enquiry, setEnquiry] = useState<PropertyListing | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [preferredVisitDate, setPreferredVisitDate] = useState('');
  const [preferredVisitSlot, setPreferredVisitSlot] = useState('Flexible');
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const enquirySubmissionInFlightRef = useRef(false);

  useEffect(() => {
    const syncCategoryFromHash = () => {
      const match = window.location.hash.match(/^#property-category\/(.+)$/);
      if (!match) {
        setCategory('all');
        return;
      }
      try {
        const requestedCategory = decodeURIComponent(match[1]);
        const validCategory = CATEGORIES.find((item) => item.value === requestedCategory);
        setCategory(validCategory ? validCategory.value as PropertyCategory : 'all');
      } catch {
        setCategory('all');
      }
    };
    syncCategoryFromHash();
    window.addEventListener('hashchange', syncCategoryFromHash);
    window.addEventListener('popstate', syncCategoryFromHash);
    return () => {
      window.removeEventListener('hashchange', syncCategoryFromHash);
      window.removeEventListener('popstate', syncCategoryFromHash);
    };
  }, []);

  const selectPropertyCategory = (nextCategory: 'all' | PropertyCategory) => {
    setCategory(nextCategory);
    const nextHash = nextCategory === 'all' ? '' : `#property-category/${encodeURIComponent(nextCategory)}`;
    window.history.pushState(null, '', window.location.pathname + window.location.search + nextHash);
  };

  const detailsDialogRef = useRef<HTMLDivElement>(null);
  const enquiryDialogRef = useRef<HTMLDivElement>(null);
  const dialogOpenerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!selected && !enquiry) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (enquiry && !submitting) setEnquiry(null);
      else if (selected) setSelected(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selected, enquiry, submitting]);

  // Keep keyboard focus inside the active public dialog and return it to the opener.
  useEffect(() => {
    const dialog = enquiry ? enquiryDialogRef.current : selected ? detailsDialogRef.current : null;
    if (!dialog) {
      if (dialogOpenerRef.current?.isConnected) dialogOpenerRef.current.focus();
      dialogOpenerRef.current = null;
      return undefined;
    }

    if (!dialogOpenerRef.current) {
      dialogOpenerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    const focusableSelector = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';
    const getFocusable = () => Array.from(dialog.querySelectorAll<HTMLElement>(focusableSelector))
      .filter((element) => !element.hidden && element.getAttribute('aria-hidden') !== 'true');
    (getFocusable()[0] ?? dialog).focus();

    const handleDialogTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const focusable = getFocusable();
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const inside = dialog.contains(document.activeElement);
      if (event.shiftKey && (document.activeElement === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleDialogTab);
    return () => window.removeEventListener('keydown', handleDialogTab);
  }, [selected, enquiry, success]);

  const visible = useMemo(() => {
    const filtered = properties.filter((property) => {
      const matchesCategory = category === 'all' || property.category === category;
      const needle = search.trim().toLowerCase();
      const matchesSearch = !needle || [property.title, property.location, property.category].some((value) => value.toLowerCase().includes(needle));
      const matchesArea = !area || property.location.toLowerCase().includes(area.toLowerCase());
      return property.isPublished && matchesCategory && matchesSearch && matchesArea;
    });
    return sortPropertyListings(filtered, sortOrder);
  }, [properties, category, search, area, sortOrder]);

  const openEnquiry = (property: PropertyListing) => {
    setEnquiry(property);
    setName('');
    setPhone('');
    setNotes('');
    setPreferredVisitDate('');
    setPreferredVisitSlot('Flexible');
    setSuccess(false);
    setError('');
  };

  const submitEnquiry = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!enquiry || enquirySubmissionInFlightRef.current || submitting) return;
    const normalizedName = name.trim();
    if (!normalizedName) {
      setError('Name enter karein.');
      return;
    }
    const normalizedPhone = phone.replace(/[\s()-]/g, '');
    if (!/^(?:\+91)?[6-9]\d{9}$/.test(normalizedPhone)) {
      setError('Valid Indian mobile number enter karein.');
      return;
    }
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    if (preferredVisitDate && preferredVisitDate < today) {
      setError('Site visit date past mein select nahi kar sakte.');
      return;
    }
    enquirySubmissionInFlightRef.current = true;
    setSubmitting(true);
    setError('');
    const serviceRequired = `Property: ${enquiry.title} (${enquiry.category})`;
    const budget = formatPropertyPrice(enquiry.askingPrice);
    const visitRequest = preferredVisitDate
      ? `Preferred site visit: ${preferredVisitDate} (${preferredVisitSlot}).`
      : `Preferred site visit: Date to be coordinated (${preferredVisitSlot}).`;
    const initialMessage = `Buyer enquiry for ${enquiry.title}. Asking: ${budget}. ${visitRequest} Notes: ${notes.trim() || 'Site visit requested.'}`;
    try {
      const response = await fetch('/api/properties/enquiries', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enquiry: { name: normalizedName, phone: normalizedPhone, serviceRequired, location: enquiry.location, budget, message: initialMessage } }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || 'Enquiry submit nahi ho payi.');
      setSuccess(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Enquiry submit nahi ho payi.');
    } finally {
      enquirySubmissionInFlightRef.current = false;
      setSubmitting(false);
    }
  };

  const today = new Date();
  const minVisitDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  return (
    <div className="kk-property-page bg-slate-50 min-h-[70vh]">
      <section className="kk-public-hero kk-property-hero relative overflow-hidden bg-slate-950 text-white px-4 py-14 sm:py-20">
        {propertyHeroImage && <img src={propertyHeroImage} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover opacity-20" />}
        <div className="kk-public-hero-content relative z-10 max-w-7xl mx-auto">
          <p className="text-amber-400 text-xs font-bold uppercase tracking-[0.2em]">{managedPage?.eyebrow?.trim() || 'KlickKar Real Estate'}</p>
          <h1 className="text-3xl sm:text-5xl font-black mt-3">{managedPage?.title?.trim() || siteContent.propertyPageHeadline?.trim() || 'Properties for Sale'}</h1>
          <p className="text-slate-300 max-w-2xl mt-4 text-sm sm:text-base">{managedPage?.introduction?.trim() || siteContent.propertyPageIntroduction?.trim() || 'Residential, commercial, industrial, farmhouse aur agricultural property listings. Site inspection aur details ke liye enquiry bhejein.'}</p>
        </div>
      </section>
      {managedPage && <ManagedPageContentView content={managedPage} showHeroImage={false} />}

      <section className="mx-auto max-w-7xl px-4 pt-8">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {propertyCategoryContent.map((item) => (
            <button key={item.value} type="button" onClick={() => selectPropertyCategory(item.value)} aria-pressed={category === item.value} className={`group overflow-hidden rounded-2xl border bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg ${category === item.value ? 'border-rose-500 ring-2 ring-rose-100' : 'border-slate-200'}`}>
              <img src={item.imageUrl} alt={item.imageAlt} loading="lazy" className="h-36 w-full object-cover transition duration-500 group-hover:scale-[1.02]" />
              <span className="block p-4">
                <span className="block text-base font-black text-slate-900">{item.title}</span>
                <span className="mt-2 block text-xs leading-relaxed text-slate-600">{item.description}</span>
                <span className="mt-3 inline-flex text-xs font-bold text-rose-700">Explore {item.title} <span aria-hidden="true">→</span></span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="kk-property-content max-w-7xl mx-auto px-4 py-8 space-y-6">
        <div className="kk-property-toolbar flex flex-col lg:flex-row gap-4 lg:items-center lg:justify-between">
          <div className="flex gap-2 overflow-x-auto pb-1">
            {CATEGORIES.map((item) => (
              <button key={item.value} type="button" onClick={() => selectPropertyCategory(item.value)} className={`shrink-0 px-3 py-2 rounded-full text-xs font-bold border ${category === item.value ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'}`}>{item.label}</button>
            ))}
          </div>
          <div className="flex w-full flex-col gap-2 sm:flex-row lg:max-w-xl">
            <input aria-label="Search properties by title, category or location" maxLength={200} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by property or location..." className="w-full min-w-0 flex-1 bg-white border border-slate-200 rounded-xl px-4 py-3 text-sm" />
            <select aria-label="Sort property listings" value={sortOrder} onChange={(event) => setSortOrder(event.target.value as PropertySortOrder)} className="w-full sm:w-auto bg-white border border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-700">
              <option value="default">Recommended order</option>
              <option value="newest">Newest first</option>
              <option value="price-low-high">Price: low to high</option>
              <option value="price-high-low">Price: high to low</option>
              <option value="title-a-z">Title: A to Z</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1" aria-label="Quick location filters">
          <button type="button" onClick={() => setArea('')} aria-pressed={!area} className={`shrink-0 rounded-full border px-3 py-2 text-[11px] font-bold ${!area ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600'}`}>All NCR</button>
          {NCR_AREAS.map((item) => (
            <button key={item.value} type="button" onClick={() => setArea((current) => current === item.value ? '' : item.value)} aria-pressed={area === item.value} className={`shrink-0 rounded-full border px-3 py-2 text-[11px] font-bold ${area === item.value ? 'border-rose-600 bg-rose-600 text-white' : 'border-slate-200 bg-white text-slate-600'}`}>{item.label}</button>
          ))}
        </div>

        {propertyLoadStatus === 'loaded' && <p className="text-xs text-slate-500">Showing {visible.length} published {visible.length === 1 ? 'listing' : 'listings'} for sale.</p>}
        {propertyLoadStatus === 'loading' ? (
          <div role="status" className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">Property listings load ho rahi hain…</div>
        ) : propertyLoadStatus === 'error' ? (
          <div role="alert" className="bg-amber-50 border border-amber-200 rounded-2xl p-8 text-center">
            <h2 className="font-bold text-amber-900">Listings temporarily unavailable</h2>
            <p className="text-sm text-amber-800 mt-2">Property data abhi load nahi ho paya. Please thodi der baad retry karein.</p>
            <button type="button" onClick={retryPropertyLoad} className="mt-4 px-4 py-2 rounded-xl bg-white border border-amber-300 text-xs font-bold text-amber-900">Retry</button>
          </div>
        ) : visible.length === 0 ? (
          <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-12 text-center">
            <h2 className="font-bold text-slate-800">No Properties Found</h2>
            <p className="text-sm text-slate-500 mt-2">Abhi is filter ke liye koi published listing available nahi hai.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              {(category !== 'all' || search.trim() || area) && (
                <button type="button" onClick={() => { selectPropertyCategory('all'); setSearch(''); setArea(''); }} className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50">Clear filters</button>
              )}
              <button type="button" onClick={() => setActiveNav('contact')} className="rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-rose-700">Send a property enquiry</button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
            {visible.map((property) => (
              <article key={property.id} className="kk-property-card bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
                {property.imageUrl ? <img src={property.imageUrl} alt={property.title} className="kk-property-card-image w-full h-52 object-cover" loading="lazy" /> : <div className="w-full h-52 bg-slate-100 flex items-center justify-center text-slate-400 text-xs">Image available on request</div>}
                <div className="p-5 space-y-3">
                  <div className="flex justify-between gap-2 items-center">
                    <span className="text-[10px] uppercase tracking-wide font-bold text-rose-700">{property.category}</span>
                    {property.isSample && <span className="text-[9px] bg-amber-50 text-amber-800 rounded-full px-2 py-1 font-bold">Demo Showcase</span>}
                  </div>
                  <h2 className="text-lg font-black text-slate-900">{property.title}</h2>
                  <p className="text-xs text-slate-500">{property.location}</p>
                  <p className="text-lg font-black text-slate-900">{formatPropertyPrice(property.askingPrice)}</p>
                  <div className="flex flex-wrap gap-3 text-[11px] text-slate-500">
                    {property.plotArea && <span>Plot: {property.plotArea}</span>}
                    {property.builtUpArea && <span>Built-up: {property.builtUpArea}</span>}
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button type="button" onClick={() => setSelected(property)} className="flex-1 px-3 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold">View Details</button>
                    <button type="button" onClick={() => openEnquiry(property)} className="flex-1 px-3 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold">Enquire Now</button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {selected && (
        <div role="dialog" aria-modal="true" aria-labelledby="property-details-title" aria-describedby="property-details-description" className="fixed inset-0 z-[90] bg-slate-950/70 p-4 overflow-y-auto flex items-center justify-center" onClick={() => setSelected(null)}>
          <div ref={detailsDialogRef} tabIndex={-1} className="kk-property-dialog bg-white rounded-2xl w-full max-w-3xl p-5 sm:p-7 space-y-4" onClick={(event) => event.stopPropagation()}>
            <div className="flex justify-between gap-3"><h2 id="property-details-title" className="text-xl font-black">{selected.title}</h2><button type="button" aria-label="Close property details" onClick={() => setSelected(null)} className="text-slate-500 font-bold">Close</button></div>
            {selected.imageUrl && <img src={selected.imageUrl} alt={selected.title} className="w-full max-h-80 object-cover rounded-xl" />}
            {selected.additionalImages?.length > 0 && <div className="grid grid-cols-3 gap-2">{selected.additionalImages.map((url, index) => <img key={`${url}-${index}`} src={url} alt={`${selected.title} — additional photo ${index + 1}`} className="w-full h-24 object-cover rounded-lg" loading="lazy" />)}</div>}
            <p id="property-details-description" className="text-sm text-slate-600">{selected.description}</p>
            <p className="font-bold">{formatPropertyPrice(selected.askingPrice)}</p>
            <div className="grid grid-cols-2 gap-3 text-xs text-slate-600"><p>Category: {selected.category}</p><p>Location: {selected.location}</p><p>Plot area: {selected.plotArea || 'Not specified'}</p><p>Built-up area: {selected.builtUpArea || 'Not specified'}</p></div>
            {selected.features.length > 0 && <ul className="list-disc pl-5 text-sm text-slate-600">{selected.features.map((feature) => <li key={feature}>{feature}</li>)}</ul>}
            {selected.isSample && <p className="text-xs font-bold text-amber-800">Demo Showcase / Reference Architecture — not a verified live listing.</p>}
            <button type="button" onClick={() => { setSelected(null); openEnquiry(selected); }} className="px-5 py-3 rounded-xl bg-rose-600 text-white text-xs font-bold">Enquire Now</button>
          </div>
        </div>
      )}

      {enquiry && (
        <div role="dialog" aria-modal="true" aria-labelledby="property-enquiry-title" aria-describedby="property-enquiry-description" className="fixed inset-0 z-[95] bg-slate-950/70 p-4 overflow-y-auto flex items-center justify-center">
          <div ref={enquiryDialogRef} tabIndex={-1} className="kk-property-dialog kk-property-enquiry-dialog bg-white rounded-2xl w-full max-w-lg p-5 sm:p-7">
            <div className="flex justify-between items-center gap-3 mb-4"><h2 id="property-enquiry-title" className="text-lg font-black">Property Enquiry</h2><button type="button" aria-label="Close property enquiry" onClick={() => !submitting && setEnquiry(null)} disabled={submitting} className="text-slate-500 font-bold disabled:opacity-50">Close</button></div>
            <p id="property-enquiry-description" className="text-xs text-slate-500">{enquiry.title} · {enquiry.location}</p>
            {success ? <div role="status" aria-live="polite" className="p-5 bg-emerald-50 text-emerald-800 rounded-xl text-sm font-semibold">Thank you. Aapki enquiry website par record ho gayi hai. KlickKar team ise Admin enquiry panel mein review kar sakti hai.</div> : (
              <form onSubmit={submitEnquiry} className="space-y-3">
                <label className="block text-xs font-bold">Name *
                  <input required autoComplete="name" maxLength={120} value={name} onChange={(event) => setName(event.target.value)} className="mt-1 w-full border rounded-lg p-3 font-normal" />
                </label>
                <label className="block text-xs font-bold">Mobile number *
                  <input required type="tel" inputMode="tel" autoComplete="tel" maxLength={20} value={phone} onChange={(event) => setPhone(event.target.value)} className="mt-1 w-full border rounded-lg p-3 font-normal" />
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block text-xs font-bold">Preferred Site Visit Date
                    <input type="date" min={minVisitDate} value={preferredVisitDate} onChange={(event) => setPreferredVisitDate(event.target.value)} className="mt-1 w-full border rounded-lg p-3 font-normal" />
                  </label>
                  <label className="block text-xs font-bold">Preferred Time
                    <select value={preferredVisitSlot} onChange={(event) => setPreferredVisitSlot(event.target.value)} className="mt-1 w-full border rounded-lg p-3 font-normal">
                      <option value="Flexible">Flexible</option>
                      <option value="Morning (9 AM–12 PM)">Morning (9 AM–12 PM)</option>
                      <option value="Afternoon (12 PM–4 PM)">Afternoon (12 PM–4 PM)</option>
                      <option value="Evening (4 PM–7 PM)">Evening (4 PM–7 PM)</option>
                    </select>
                  </label>
                </div>
                <label className="block text-xs font-bold">Notes
                  <textarea rows={3} maxLength={1600} value={notes} onChange={(event) => setNotes(event.target.value)} className="mt-1 w-full border rounded-lg p-3 font-normal" placeholder="Property details or site visit requirements..." />
                </label>
                {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
                <button type="submit" disabled={submitting} className="w-full rounded-xl bg-rose-600 text-white p-3 text-xs font-bold disabled:opacity-50">{submitting ? 'Submitting…' : 'Submit Enquiry'}</button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
