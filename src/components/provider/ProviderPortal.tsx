import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Booking, BookingStatus, QuotationItem } from '../../types';
import { GST_STATE_CODES } from '../../data/companyDetails';
import { formatINR, formatDateIN, calculateGSTBreakdown } from '../../utils/gstHelper';
import { getProviderQuotationTerms } from '../../utils/providerQuotationTerms.ts';
import { isValidProviderQuotationAmount, MAX_PROVIDER_QUOTATION_AMOUNT } from '../../utils/quotationLimits.ts';
import { ProfileSettings } from '../common/ProfileSettings';
import {
  Wrench,
  CheckCircle,
  Clock,
  Plus,
  Trash2,
  FileText,
  User,
  MapPin,
  Send,
  Building,
  Award,
  DollarSign,
  TrendingUp,
  Lock,
  ArrowRight,
  Eye,
} from 'lucide-react';

export const ProviderPortal: React.FC = () => {
  const {
    bookings,
    providers,
    currentUser,
    openAuthModal,
    updateBookingStatus,
    proposeBookingSiteVisit,
    uploadBookingSiteVisitPhoto,
    addQuotation,
    setSelectedQuotation,
    quotations,
  } = useApp();

  // Keep hook order stable when authentication state changes.
  const isAuthorized = !!currentUser && (currentUser.role === 'provider' || currentUser.role === 'admin');
  const unauthorizedPortal = !isAuthorized ? (
      <div className="max-w-4xl mx-auto px-4 py-16">
        <div className="bg-white rounded-3xl shadow-xl border border-slate-200 overflow-hidden text-center p-8 sm:p-12">
          <div className="w-16 h-16 bg-amber-50 text-amber-600 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-amber-100">
            <Lock className="w-8 h-8" />
          </div>
          <span className="text-xs font-mono font-bold text-amber-700 bg-amber-50 px-3 py-1 rounded-full uppercase tracking-wider border border-amber-200">
            KlickKar Partner Portal
          </span>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 mt-3">
            KlickKar Partner Authentication Required
          </h2>
          <p className="text-slate-600 text-sm max-w-lg mx-auto mt-2 mb-8">
            Partner portal access for job assignments, technical specifications and milestone updates. Payout features will appear when the verified payout workflow is enabled.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              onClick={() => openAuthModal('provider')}
              className="w-full sm:w-auto bg-amber-600 hover:bg-amber-700 text-white font-bold px-6 py-3 rounded-xl text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <Wrench className="w-4 h-4" />
              <span>Log In as KlickKar Partner</span>
            </button>
          </div>

          {import.meta.env.DEV && (
            <div className="mt-8 pt-6 border-t border-slate-100 max-w-md mx-auto">
              <p className="text-xs text-slate-500 mb-2 font-medium">Demo KlickKar Partner Account:</p>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-700 flex items-center justify-between">
                <div>
                  <span className="font-bold text-slate-900">Rajesh Sharma</span> (Fabrication Lead)
                  <div className="text-[11px] text-slate-500 font-mono">rajesh.fab@klickkar.com</div>
                </div>
                <button
                  onClick={() => openAuthModal('provider')}
                  className="bg-amber-600 text-white text-[11px] font-bold px-2.5 py-1 rounded-lg hover:bg-amber-700 cursor-pointer"
                >
                  Sign In
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    ) : null;

  // Active Provider mapping. Demo fallback is development-only; production must
  // never bind an authenticated account to a seeded provider record.
  const demoProviderId = import.meta.env.DEV && currentUser?.role === 'admin' ? 'prov-1' : '';
  const vendorId = currentUser?.role === 'provider' ? currentUser.id : demoProviderId;
  const matchedProvider = providers.find((p) => p.id === vendorId || p.email === currentUser?.email)
    || (import.meta.env.DEV && currentUser?.role === 'admin' ? providers[0] : undefined);

  type AssignedLead = {
    id: string;
    name: string;
    phone: string;
    service_required: string;
    location: string;
    budget: string | null;
    status: string;
    source: string;
    created_at: string;
    updated_at: string;
    assigned_at?: string;
    assigned_by_name?: string | null;
  };
  const [assignedLeads, setAssignedLeads] = useState<AssignedLead[]>([]);
  const [assignedLeadsLoading, setAssignedLeadsLoading] = useState(false);
  const [assignedLeadsRefreshKey, setAssignedLeadsRefreshKey] = useState(0);
  const [assignedLeadsError, setAssignedLeadsError] = useState('');

  useEffect(() => {
    if (currentUser?.role !== 'provider') {
      setAssignedLeads([]);
      setAssignedLeadsError('');
      setAssignedLeadsLoading(false);
      return;
    }
    const controller = new AbortController();
    setAssignedLeadsLoading(true);
    setAssignedLeadsError('');
    fetch('/api/properties/enquiries/assigned', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || 'Unable to load assigned leads.');
        return payload as { leads?: AssignedLead[] };
      })
      .then((payload) => setAssignedLeads(Array.isArray(payload.leads) ? payload.leads : []))
      .catch((error: unknown) => {
        if (error instanceof Error && error.name === 'AbortError') return;
        setAssignedLeadsError(error instanceof Error ? error.message : 'Unable to load assigned leads.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setAssignedLeadsLoading(false);
      });
    return () => controller.abort();
  }, [currentUser?.id, currentUser?.role, assignedLeadsRefreshKey]);

  const [activeJobFilter, setActiveJobFilter] = useState<'all' | 'assigned' | 'completed'>('assigned');
  const [selectedBookingForQuote, setSelectedBookingForQuote] = useState<Booking | null>(null);

  // Status update modal state
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
  const [newStatus, setNewStatus] = useState<BookingStatus>('In Progress');
  const [statusNotes, setStatusNotes] = useState('');
  const [progressVal, setProgressVal] = useState(50);
  const [statusSaveError, setStatusSaveError] = useState('');
  const [statusSaving, setStatusSaving] = useState(false);
  const statusSubmissionInFlightRef = useRef(false);
  const [siteVisitBooking, setSiteVisitBooking] = useState<Booking | null>(null);
  const [siteVisitDate, setSiteVisitDate] = useState('');
  const [siteVisitTimeSlot, setSiteVisitTimeSlot] = useState('09:00-12:00');
  const [siteVisitNotes, setSiteVisitNotes] = useState('');
  const [siteVisitSaveError, setSiteVisitSaveError] = useState('');
  const [siteVisitSaving, setSiteVisitSaving] = useState(false);
  const siteVisitSubmissionInFlightRef = useRef(false);
  const [photoBooking, setPhotoBooking] = useState<Booking | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoUploadError, setPhotoUploadError] = useState('');
  const [photoUploading, setPhotoUploading] = useState(false);
  const photoUploadInFlightRef = useRef(false);

  // Quote builder form
  // Start every quotation with an empty line item; never prefill unapproved sample prices.
  const [quoteItems, setQuoteItems] = useState<QuotationItem[]>([
    {
      id: '1',
      description: '',
      hsnSac: '',
      quantity: 1,
      unit: 'Job',
      unitPrice: 0,
      amount: 0,
      type: 'labour',
    },
  ]);
  const [discountVal, setDiscountVal] = useState(0);
  const [quoteSaving, setQuoteSaving] = useState(false);
  const quoteSubmissionInFlightRef = useRef(false);
  const [quoteSaveError, setQuoteSaveError] = useState('');
  const [placeOfSupply, setPlaceOfSupply] = useState('');
  const [gstRateInput, setGstRateInput] = useState('');

  if (!currentUser || (currentUser.role !== 'provider' && currentUser.role !== 'admin')) return unauthorizedPortal;

  // Strict partner data isolation: only jobs assigned to this specific partner
  const myAssignedJobs = bookings.filter((b) => {
    if (currentUser.role === 'admin') return true;
    return b.assignedProviderId === vendorId || (!!matchedProvider && b.assignedProviderId === matchedProvider.id);
  });

  const displayedJobs =
    activeJobFilter === 'completed'
      ? myAssignedJobs.filter((b) => b.status === 'Completed')
      : activeJobFilter === 'assigned'
      ? myAssignedJobs.filter((b) => !['Completed', 'Cancelled', 'Rejected'].includes(b.status))
      : myAssignedJobs;

  const completedJobBudgetEstimate = myAssignedJobs
    .filter((b) => b.status === 'Completed')
    .reduce((acc, curr) => acc + (curr.budgetEstimate || 0), 0);

  const startQuotationForBooking = (booking: Booking) => {
    setQuoteItems([{
      id: '1',
      description: '',
      hsnSac: '',
      quantity: 1,
      unit: 'Job',
      unitPrice: 0,
      amount: 0,
      type: 'labour',
    }]);
    setDiscountVal(0);
    setPlaceOfSupply('');
    setGstRateInput('');
    setQuoteSaveError('');
    setSelectedBookingForQuote(booking);
  };

  const handleAddItem = () => {
    setQuoteItems((prev) => [
      ...prev,
      {
        id: Date.now().toString(),
        description: '',
        hsnSac: '',
        quantity: 1,
        unit: 'Job',
        unitPrice: 0,
        amount: 0,
        type: 'labour',
      },
    ]);
  };

  const handleRemoveItem = (id: string) => {
    setQuoteItems((prev) => prev.filter((i) => i.id !== id));
  };

  const handleItemChange = (id: string, field: keyof QuotationItem, value: any) => {
    setQuoteItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const updated = { ...item, [field]: value };
        if (field === 'quantity' || field === 'unitPrice') {
          const lineTotal = Number(updated.quantity) * Number(updated.unitPrice);
          updated.amount = Number.isFinite(lineTotal)
            ? Math.round((lineTotal + Number.EPSILON) * 100) / 100
            : 0;
        }
        return updated;
      })
    );
  };

  const handleSaveQuotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBookingForQuote || quoteSubmissionInFlightRef.current || quoteSaving) return;
    setQuoteSaveError('');
    if (!placeOfSupply) {
      setQuoteSaveError('Select the actual GST place of supply before sending this quotation.');
      return;
    }
    const confirmedGstRate = gstRateInput.trim() === '' ? Number.NaN : Number(gstRateInput);
    if (!Number.isFinite(confirmedGstRate) || confirmedGstRate < 0 || confirmedGstRate > 28) {
      setQuoteSaveError('Enter the GST rate confirmed for the applicable HSN/SAC (0% to 28%). Do not assume a rate.');
      return;
    }
    const hasInvalidLineItem = quoteItems.length === 0 || quoteItems.some((item) =>
      !item.description.trim() ||
      !isValidProviderQuotationAmount(item.quantity) ||
      !isValidProviderQuotationAmount(item.unitPrice) ||
      !isValidProviderQuotationAmount(item.amount)
    );
    if (hasInvalidLineItem) {
      setQuoteSaveError('Complete every line item with a description, positive quantity, and positive rate before sending.');
      return;
    }
    quoteSubmissionInFlightRef.current = true;
    setQuoteSaving(true);
    try {
      const subtotal = Math.round(
        (quoteItems.reduce((acc, it) => acc + Number(it.amount || 0), 0) + Number.EPSILON) * 100
      ) / 100;
      const discount = Math.round((Number(discountVal) + Number.EPSILON) * 100) / 100;
      if (subtotal > MAX_PROVIDER_QUOTATION_AMOUNT) {
        setQuoteSaveError('Quotation subtotal cannot exceed ₹10 crore. Split larger work into separately approved quotations.');
        return;
      }
      if (!Number.isFinite(discount) || discount < 0 || discount > subtotal) {
        setQuoteSaveError('Discount must be zero or more and cannot exceed the quotation subtotal.');
        return;
      }
      const taxableAfterDiscount = Math.max(0, subtotal - discount);
      const gstBreak = calculateGSTBreakdown(taxableAfterDiscount, placeOfSupply.slice(0, 2), confirmedGstRate);
      const newQuote = await addQuotation({
        bookingId: selectedBookingForQuote.id,
        validUntil: new Date(Date.now() + 86400000 * 15).toISOString().split('T')[0],
        customerName: selectedBookingForQuote.customerName,
        customerPhone: selectedBookingForQuote.customerPhone,
        customerEmail: selectedBookingForQuote.customerEmail,
        customerAddress: selectedBookingForQuote.customerAddress,
        serviceCategory: selectedBookingForQuote.serviceCategory,
        placeOfSupply,
        items: quoteItems,
        subtotal,
        discount,
        gstRate: confirmedGstRate,
        gstType: gstBreak.type,
        cgstAmount: gstBreak.cgstAmount,
        sgstAmount: gstBreak.sgstAmount,
        igstAmount: gstBreak.igstAmount,
        grandTotal: gstBreak.grandTotal,
        terms: getProviderQuotationTerms(),
        status: 'Sent',
        providerNotes: `Quotation prepared by ${currentUser.name}`,
      });
      setSelectedBookingForQuote(null);
      setSelectedQuotation(newQuote);
    } catch (error) {
      setQuoteSaveError(error instanceof Error ? error.message : 'Unable to save quotation.');
    } finally {
      quoteSubmissionInFlightRef.current = false;
      setQuoteSaving(false);
    }
  };

  const indiaToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

  const openSiteVisitProposal = (booking: Booking) => {
    setSiteVisitBooking(booking);
    setSiteVisitDate(booking.siteVisitProposal?.visitDate || indiaToday);
    setSiteVisitTimeSlot(booking.siteVisitProposal?.timeSlot || '09:00-12:00');
    setSiteVisitNotes(booking.siteVisitProposal?.notes || '');
    setSiteVisitSaveError('');
  };

  const handleSaveSiteVisitProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!siteVisitBooking || siteVisitSubmissionInFlightRef.current || siteVisitSaving) return;
    siteVisitSubmissionInFlightRef.current = true;
    setSiteVisitSaving(true);
    setSiteVisitSaveError('');
    try {
      await proposeBookingSiteVisit(siteVisitBooking.id, {
        visitDate: siteVisitDate,
        timeSlot: siteVisitTimeSlot,
        notes: siteVisitNotes,
      });
      setSiteVisitBooking(null);
    } catch (error) {
      setSiteVisitSaveError(error instanceof Error ? error.message : 'Unable to submit the site visit proposal.');
    } finally {
      siteVisitSubmissionInFlightRef.current = false;
      setSiteVisitSaving(false);
    }
  };

  const openPhotoUpload = (booking: Booking) => {
    setPhotoBooking(booking);
    setPhotoFile(null);
    setPhotoCaption('');
    setPhotoUploadError('');
  };

  const handlePhotoFileSelected = (file?: File) => {
    setPhotoUploadError('');
    if (!file) {
      setPhotoFile(null);
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setPhotoFile(null);
      setPhotoUploadError('Choose a JPG, PNG, or WebP photo.');
      return;
    }
    if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
      setPhotoFile(null);
      setPhotoUploadError('Site visit photos must be 5 MB or smaller.');
      return;
    }
    setPhotoFile(file);
  };

  const handleUploadSitePhoto = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!photoBooking || !photoFile || photoUploadInFlightRef.current || photoUploading) return;
    photoUploadInFlightRef.current = true;
    setPhotoUploading(true);
    setPhotoUploadError('');
    try {
      await uploadBookingSiteVisitPhoto(photoBooking.id, photoFile, photoCaption.trim());
      setPhotoBooking(null);
      setPhotoFile(null);
      setPhotoCaption('');
    } catch (error) {
      setPhotoUploadError(error instanceof Error ? error.message : 'Unable to upload site visit photo.');
    } finally {
      photoUploadInFlightRef.current = false;
      setPhotoUploading(false);
    }
  };

  const handleSaveStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBooking || statusSubmissionInFlightRef.current || statusSaving) return;
    statusSubmissionInFlightRef.current = true;
    setStatusSaving(true);
    setStatusSaveError('');
    try {
      // A completed job must always report full progress to customers.
      const finalProgress = newStatus === 'Completed' ? 100 : progressVal;
      await updateBookingStatus(
        editingBooking.id,
        newStatus,
        statusNotes,
        finalProgress
      );
      setEditingBooking(null);
    } catch (error) {
      setStatusSaveError(error instanceof Error ? error.message : 'Unable to save booking progress.');
    } finally {
      statusSubmissionInFlightRef.current = false;
      setStatusSaving(false);
    }
  };

  return (
    <div className="kk-portal-root kk-provider-portal max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      {/* Header Profile Bar */}
      <div className="kk-portal-hero kk-provider-portal-hero bg-slate-900 text-white rounded-3xl p-6 sm:p-8 mb-8 shadow-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
            <Wrench className="w-8 h-8" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold text-amber-400 uppercase tracking-wider bg-amber-950 px-2 py-0.5 rounded border border-amber-800">
                KlickKar Partner
              </span>
              <span className="text-xs text-slate-400">Account: {currentUser.email}</span>
            </div>
            <h1 className="text-2xl font-black text-white mt-1">
              {currentUser.name}
            </h1>
            <p className="text-xs text-slate-400">
              Partner Type: {matchedProvider?.partnerType === 'field_sales' ? 'Field Sales' : matchedProvider?.partnerType === 'technician' ? 'Technician' : matchedProvider?.partnerType === 'vendor' ? 'Vendor' : 'Not set'}
            </p>
            <p className="text-xs text-slate-400">
              Specialization: {matchedProvider?.specialization?.join(' • ') || 'Not available'}
            </p>
          </div>
        </div>

        <ProfileSettings />

        {/* Quick Stats */}
        <div className="grid grid-cols-3 gap-3 text-center w-full md:w-auto">
          <div className="kk-portal-metric-card bg-slate-800 p-3 rounded-xl border border-slate-700">
            <div className="text-xs text-slate-400">My Active Jobs</div>
            <div className="text-xl font-bold font-mono text-amber-400">
              {myAssignedJobs.filter((b) => !['Completed', 'Cancelled', 'Rejected'].includes(b.status)).length}
            </div>
          </div>
          <div className="kk-portal-metric-card bg-slate-800 p-3 rounded-xl border border-slate-700">
            <div className="text-xs text-slate-400">Completed</div>
            <div className="text-xl font-bold font-mono text-emerald-400">
              {myAssignedJobs.filter((b) => b.status === 'Completed').length}
            </div>
          </div>
          <div className="kk-portal-metric-card bg-slate-800 p-3 rounded-xl border border-slate-700">
            <div className="text-xs text-slate-400">Completed Job Budget (Estimate)</div>
            <div className="text-sm font-bold font-mono text-blue-400">
              {formatINR(completedJobBudgetEstimate)}
            </div>
          </div>
        </div>
      </div>

      <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
        <strong>Partner earnings & payouts:</strong> The figure above is the sum of booking budget estimates for completed jobs; it is not verified project revenue, commission or payable earnings. Commission rates and payout balances will appear only after the verified partner payout workflow is enabled.
      </div>

      {/* Leads assigned by Admin are separate from converted booking work orders. */}
      {currentUser.role === 'provider' && (
        <section className="mb-8 rounded-2xl border border-amber-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-black text-slate-900">My Assigned Leads</h2>
              <p className="mt-1 text-xs text-slate-500">New customer enquiries assigned to your KlickKar Partner account. These are not bookings until Admin converts them.</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-fit rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">{assignedLeads.length} Leads</span>
              <button type="button" onClick={() => setAssignedLeadsRefreshKey((value) => value + 1)} disabled={assignedLeadsLoading} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Refresh</button>
            </div>
          </div>

          {assignedLeadsLoading ? (
            <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600" role="status">Loading your assigned leads…</p>
          ) : assignedLeadsError ? (
            <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">{assignedLeadsError}</p>
          ) : assignedLeads.length === 0 ? (
            <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Abhi aapko koi new lead assign nahi hui hai. Admin ke assign karte hi yahan dikh jayegi.</p>
          ) : (
            <div className="mt-4 grid gap-3 lg:grid-cols-2">
              {assignedLeads.map((lead) => (
                <article key={lead.id} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="font-bold text-slate-900">{lead.name}</h3>
                    <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-800">{lead.status || 'New'}</span>
                  </div>
                  <p className="mt-2 text-sm font-semibold text-slate-800">{lead.service_required}</p>
                  <div className="mt-3 grid gap-2 text-xs text-slate-600 sm:grid-cols-2">
                    <p className="flex items-start gap-2"><MapPin className="h-4 w-4 shrink-0 text-amber-700" />{lead.location}</p>
                    <p className="flex items-start gap-2"><User className="h-4 w-4 shrink-0 text-amber-700" />{lead.phone}</p>
                    <p><strong>Budget:</strong> {lead.budget || 'Not provided'}</p>
                    <p><strong>Received:</strong> {lead.created_at ? new Date(lead.created_at).toLocaleString('en-IN') : 'Not available'}</p>
                    <p><strong>Assigned by:</strong> {lead.assigned_by_name || 'Not available'}</p>
                    <p><strong>Assigned at:</strong> {lead.assigned_at ? new Date(lead.assigned_at).toLocaleString('en-IN') : 'Not available'}</p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Navigation Filter */}
      <div className="flex items-center gap-2 mb-6 bg-slate-100 p-1.5 rounded-xl border border-slate-200 w-fit">
        <button
          onClick={() => setActiveJobFilter('assigned')}
          className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all cursor-pointer ${
            activeJobFilter === 'assigned'
              ? 'bg-white text-amber-800 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Active Work Orders ({myAssignedJobs.filter((b) => !['Completed', 'Cancelled', 'Rejected'].includes(b.status)).length})
        </button>
        <button
          onClick={() => setActiveJobFilter('completed')}
          className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all cursor-pointer ${
            activeJobFilter === 'completed'
              ? 'bg-white text-amber-800 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Finished Projects ({myAssignedJobs.filter((b) => b.status === 'Completed').length})
        </button>
        <button
          onClick={() => setActiveJobFilter('all')}
          className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all cursor-pointer ${
            activeJobFilter === 'all'
              ? 'bg-white text-amber-800 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          All Assigned Records ({myAssignedJobs.length})
        </button>
      </div>

      {/* Jobs List */}
      <div className="space-y-4">
        {displayedJobs.length === 0 ? (
          <div className="bg-white rounded-2xl p-12 text-center border border-slate-200">
            <Wrench className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <h3 className="text-base font-bold text-slate-700">No work orders assigned</h3>
            <p className="text-xs text-slate-500 mt-1">
              New projects assigned to you by KlickKar operations will appear here for site survey and fabrication.
            </p>
          </div>
        ) : (
          displayedJobs.map((b) => (
            <div
              key={b.id}
              className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-xs bg-slate-100 text-slate-800 px-2.5 py-0.5 rounded border border-slate-200">
                      {b.bookingNumber}
                    </span>
                    <span className="text-xs font-bold text-amber-800 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200">
                      {b.status}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 mt-2">{b.serviceName}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Customer: <span className="font-bold text-slate-800">{b.customerName}</span> • Phone: <a href={`tel:${b.customerPhone}`} className="text-blue-600 font-semibold">{b.customerPhone}</a>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => {
                      setEditingBooking(b);
                      setNewStatus(b.status);
                      setStatusNotes(b.statusNotes || '');
                      setProgressVal(b.progressPercentage ?? 50);
                    }}
                    className="bg-slate-900 hover:bg-slate-800 text-white font-bold px-3.5 py-2 rounded-xl text-xs transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Update Status & Progress</span>
                  </button>
                  {!['Completed', 'Cancelled', 'Rejected'].includes(b.status) && b.siteVisitProposal?.status !== 'confirmed' && (
                    <button
                      type="button"
                      onClick={() => openSiteVisitProposal(b)}
                      className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold text-blue-800 hover:bg-blue-100"
                    >
                      Propose Site Visit
                    </button>
                  )}
                  {!['Cancelled', 'Rejected'].includes(b.status) && (b.siteVisitPhotos?.length || 0) < 12 && (
                    <button
                      type="button"
                      onClick={() => openPhotoUpload(b)}
                      className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                    >
                      Upload Site Photo ({b.siteVisitPhotos?.length || 0}/12)
                    </button>
                  )}

                  {!['Completed', 'Cancelled', 'Rejected'].includes(b.status) && (
                    <button
                      onClick={() => startQuotationForBooking(b)}
                      className="bg-amber-600 hover:bg-amber-700 text-white font-bold px-3.5 py-2 rounded-xl text-xs transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Create / Send Quotation</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 text-xs text-slate-600">
                <div>
                  <div className="text-[11px] font-bold text-slate-400 uppercase">Site Location</div>
                  <div className="flex items-start gap-1 mt-1 text-slate-800">
                    <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                    <span>{b.customerAddress}</span>
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-bold text-slate-400 uppercase">Site Survey Appointment</div>
                  <div className="flex items-center gap-1 mt-1 text-slate-800">
                    <Clock className="w-3.5 h-3.5 text-blue-500" />
                    <span>{b.siteVisitProposal ? `${formatDateIN(b.siteVisitProposal.visitDate)} (${b.siteVisitProposal.timeSlot.replace('-', '–')})` : `${formatDateIN(b.preferredDate)} (${b.preferredTimeSlot})`}</span>
                  </div>
                  {b.siteVisitProposal && (
                    <p className={`mt-1 text-[11px] font-semibold ${b.siteVisitProposal.status === 'confirmed' ? 'text-emerald-700' : b.siteVisitProposal.status === 'declined' ? 'text-rose-700' : 'text-amber-700'}`}>
                      {b.siteVisitProposal.status === 'confirmed' ? 'Admin confirmed' : b.siteVisitProposal.status === 'declined' ? 'Admin declined — submit a revised proposal' : 'Awaiting Admin confirmation'}
                      {b.siteVisitProposal.reviewNotes ? ` · ${b.siteVisitProposal.reviewNotes}` : ''}
                    </p>
                  )}
                </div>

                <div>
                  <div className="text-[11px] font-bold text-slate-400 uppercase">Work Progress ({b.status === 'Completed' ? 100 : Math.min(100, Math.max(0, b.progressPercentage ?? 10))}%)</div>
                  <div className="w-full bg-slate-100 h-2 rounded-full mt-2 overflow-hidden">
                    <div
                      className="bg-amber-500 h-full rounded-full transition-all"
                      style={{ width: `${b.status === "Completed" ? 100 : Math.min(100, Math.max(0, b.progressPercentage ?? 10))}%` }}
                    ></div>
                  </div>
                  {b.statusNotes && (
                    <div className="text-[11px] text-slate-500 mt-1 italic">
                      "{b.statusNotes}"
                    </div>
                  )}
                </div>
              </div>
              {b.siteVisitPhotos && b.siteVisitPhotos.length > 0 && (
                <section className="mt-4 border-t border-slate-100 pt-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700">Site Visit Photo Evidence</h4>
                    <span className="text-[10px] font-semibold text-slate-500">{b.siteVisitPhotos.length}/12 photos</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {b.siteVisitPhotos.map((photo) => (
                      <figure key={photo.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                        <a href={'/api/workflows/bookings/' + encodeURIComponent(b.id) + '/site-visit-photos/' + encodeURIComponent(photo.id)} target="_blank" rel="noreferrer" className="block">
                          <img
                            src={'/api/workflows/bookings/' + encodeURIComponent(b.id) + '/site-visit-photos/' + encodeURIComponent(photo.id)}
                            alt={photo.caption || 'Site visit evidence'}
                            loading="lazy"
                            className="h-32 w-full bg-slate-100 object-cover"
                          />
                        </a>
                        {photo.caption && <figcaption className="p-2 text-[11px] text-slate-700">{photo.caption}</figcaption>}
                        <p className="px-2 pb-2 text-[10px] text-slate-400">{new Date(photo.uploadedAt).toLocaleString('en-IN')}</p>
                      </figure>
                    ))}
                  </div>
                </section>
              )}
            </div>
          ))
        )}
      </div>

      {/* Modal: Propose Site Visit */}
      {siteVisitBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-slate-900">Propose Site Visit</h3>
            <p className="mt-1 text-xs text-slate-500">{siteVisitBooking.bookingNumber} · {siteVisitBooking.serviceName}</p>
            <p className="mt-3 rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs text-blue-900">
              This is a request, not a confirmed appointment. KlickKar Admin will review it and send the confirmation through this portal.
            </p>
            <form onSubmit={handleSaveSiteVisitProposal} className="mt-4 space-y-3">
              {siteVisitSaveError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{siteVisitSaveError}</p>}
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-slate-700">Proposed Visit Date</label>
                <input
                  type="date"
                  required
                  min={indiaToday}
                  value={siteVisitDate}
                  disabled={siteVisitSaving}
                  onChange={(e) => setSiteVisitDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-slate-700">Time Window</label>
                <select
                  value={siteVisitTimeSlot}
                  disabled={siteVisitSaving}
                  onChange={(e) => setSiteVisitTimeSlot(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm"
                >
                  <option value="09:00-12:00">9:00 AM – 12:00 PM</option>
                  <option value="12:00-15:00">12:00 PM – 3:00 PM</option>
                  <option value="15:00-18:00">3:00 PM – 6:00 PM</option>
                  <option value="18:00-20:00">6:00 PM – 8:00 PM</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-slate-700">Visit Notes (Optional)</label>
                <textarea
                  rows={3}
                  maxLength={800}
                  value={siteVisitNotes}
                  disabled={siteVisitSaving}
                  onChange={(e) => setSiteVisitNotes(e.target.value)}
                  placeholder="Share access instructions, survey requirements or availability details."
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button type="button" disabled={siteVisitSaving} onClick={() => setSiteVisitBooking(null)} className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-50">Cancel</button>
                <button type="submit" disabled={siteVisitSaving || !siteVisitDate} className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50">
                  {siteVisitSaving ? 'Submitting…' : 'Submit Proposal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Upload Site Visit Photo */}
      {photoBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-slate-900">Upload Site Visit Photo</h3>
            <p className="mt-1 text-xs text-slate-500">{photoBooking.bookingNumber} · {photoBooking.serviceName}</p>
            <p className="mt-3 rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-xs text-emerald-900">
              Photos are stored privately. Only this booking's assigned Partner, Admin and customer can view them.
            </p>
            <form onSubmit={handleUploadSitePhoto} className="mt-4 space-y-3">
              {photoUploadError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{photoUploadError}</p>}
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-slate-700">Photo (JPG, PNG or WebP · up to 5 MB)</label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  required
                  disabled={photoUploading}
                  onChange={(e) => handlePhotoFileSelected(e.target.files?.[0])}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs"
                />
                {photoFile && <p className="mt-1 text-[11px] text-slate-500">{photoFile.name} · {(photoFile.size / 1024 / 1024).toFixed(2)} MB</p>}
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-slate-700">Caption / Work Note (Optional)</label>
                <textarea
                  rows={2}
                  maxLength={240}
                  value={photoCaption}
                  disabled={photoUploading}
                  onChange={(e) => setPhotoCaption(e.target.value)}
                  placeholder="e.g. Site measurement, material delivery or completed work area."
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button type="button" disabled={photoUploading} onClick={() => setPhotoBooking(null)} className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-50">Cancel</button>
                <button type="submit" disabled={photoUploading || !photoFile} className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50">
                  {photoUploading ? 'Uploading…' : 'Upload Photo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Update Status */}
      {editingBooking && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900 mb-1">
              Update Execution Status: {editingBooking.bookingNumber}
            </h3>
            <p className="text-xs text-slate-500 mb-4">{editingBooking.serviceName}</p>

            <form onSubmit={handleSaveStatus} className="space-y-4">
              {statusSaveError && <p role="alert" className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">{statusSaveError}</p>}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Status</label>
                <select
                  value={newStatus}
                  disabled={statusSaving}
                  onChange={(e) => setNewStatus(e.target.value as BookingStatus)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="Under Review">Under Review</option>
                  <option value="Scheduled">Scheduled for Site Inspection</option>
                  <option value="In Progress">In Progress (Fabrication / Installation)</option>
                  <option value="Awaiting Information">Awaiting Information</option>
                  <option value="Completed">Completed (Final Delivery Sign-off)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  Progress Percentage ({progressVal}%)
                </label>
                <input
                  type="range"
                  disabled={statusSaving}
                  min="0"
                  max="100"
                  step="5"
                  value={progressVal}
                  onChange={(e) => setProgressVal(Number(e.target.value))}
                  className="w-full accent-amber-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  Field Progress Notes
                </label>
                <textarea
                  rows={3}
                  disabled={statusSaving}
                  value={statusNotes}
                  onChange={(e) => setStatusNotes(e.target.value)}
                  placeholder="e.g. MS structural frame cut and welded, applying anti-rust primer today."
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                ></textarea>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingBooking(null)}
                  disabled={statusSaving}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-50 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={statusSaving}
                  className="px-4 py-2 text-xs font-bold bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-xl shadow-xs"
                >
                  {statusSaving ? 'Saving…' : 'Save Status'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Create Quotation */}
      {selectedBookingForQuote && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-bold text-slate-900 mb-1">
              Prepare Itemized Quotation for {selectedBookingForQuote.customerName}
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Project: {selectedBookingForQuote.serviceName} ({selectedBookingForQuote.bookingNumber})
            </p>

            <form onSubmit={handleSaveQuotation} className="space-y-4">
              {quoteSaveError && <p role="alert" className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">{quoteSaveError}</p>}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Actual GST Place of Supply</label>
                  <select
                    value={placeOfSupply}
                    onChange={(e) => setPlaceOfSupply(e.target.value)}
                    required
                    className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs"
                  >
                    <option value="">Select customer place of supply</option>
                    {Object.entries(GST_STATE_CODES).map(([code, name]) => (
                      <option key={code} value={`${code}-${name}`}>{code} - {name}</option>
                    ))}
                  </select>
                  <p className="mt-1 text-[11px] text-slate-500">GST type is calculated by comparing this state with KlickKar’s Uttar Pradesh registration.</p>
                </div>
                <div>
                  <label htmlFor="quotation-gst-rate" className="block text-xs font-bold text-slate-700 uppercase mb-1">Confirmed GST Rate (%)</label>
                  <input
                    id="quotation-gst-rate"
                    type="number"
                    min="0"
                    max="28"
                    step="0.01"
                    value={gstRateInput}
                    onChange={(e) => setGstRateInput(e.target.value)}
                    required
                    className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs"
                    aria-describedby="quotation-gst-rate-help"
                  />
                  <p id="quotation-gst-rate-help" className="mt-1 text-[11px] text-slate-500">Enter only the rate confirmed for the applicable HSN/SAC. The system will not assume a default rate.</p>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 uppercase">Quotation Line Items</span>
                  <button
                    type="button"
                    onClick={handleAddItem}
                    className="text-xs text-amber-700 font-bold hover:underline flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Item</span>
                  </button>
                </div>

                {quoteItems.map((item, idx) => (
                  <div key={item.id} className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-600">Item #{idx + 1}</span>
                      {quoteItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          className="text-rose-600 hover:text-rose-800 text-xs font-bold"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      placeholder="Item description (e.g. 50mm PUF Wall Panels)"
                      value={item.description}
                      onChange={(e) => handleItemChange(item.id, 'description', e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs"
                      aria-label={`Quotation item ${idx + 1} description`}
                      required
                    />
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div>
                        <label className="text-[10px] text-slate-500 font-bold uppercase">HSN/SAC</label>
                        <input
                          type="text"
                          value={item.hsnSac}
                          onChange={(e) => handleItemChange(item.id, 'hsnSac', e.target.value)}
                          className="w-full bg-white border border-slate-300 rounded-lg p-1.5 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500 font-bold uppercase">Qty</label>
                        <input
                          type="number"
                          min="0.01"
                          max={MAX_PROVIDER_QUOTATION_AMOUNT}
                          step="0.01"
                          value={item.quantity}
                          onChange={(e) => handleItemChange(item.id, 'quantity', Number(e.target.value))}
                          aria-label={`Quotation item ${idx + 1} quantity`}
                          className="w-full bg-white border border-slate-300 rounded-lg p-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500 font-bold uppercase">Rate (₹)</label>
                        <input
                          type="number"
                          min="0.01"
                          max={MAX_PROVIDER_QUOTATION_AMOUNT}
                          step="0.01"
                          value={item.unitPrice}
                          onChange={(e) => handleItemChange(item.id, 'unitPrice', Number(e.target.value))}
                          aria-label={`Quotation item ${idx + 1} rate in rupees`}
                          className="w-full bg-white border border-slate-300 rounded-lg p-1.5 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500 font-bold uppercase">Amount</label>
                        <div className="p-1.5 bg-slate-100 rounded-lg text-xs font-bold font-mono text-slate-800">
                          {formatINR(item.amount)}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <label htmlFor="quotation-discount" className="text-xs font-bold text-slate-700">Discount (₹)</label>
                  <input
                    id="quotation-discount"
                    type="number"
                    min="0"
                    max={quoteItems.reduce((sum, item) => sum + Number(item.amount || 0), 0)}
                    step="0.01"
                    value={discountVal}
                    onChange={(e) => setDiscountVal(Number(e.target.value))}
                    className="w-full sm:w-40 bg-white border border-slate-300 rounded-lg p-2 text-xs font-mono"
                    aria-describedby="quotation-discount-help"
                  />
                </div>
                <p id="quotation-discount-help" className="text-[11px] text-slate-500">Discount is applied before GST and cannot exceed the line-item subtotal.</p>
                <div className="flex justify-between text-xs font-bold text-slate-800 pt-1 border-t border-slate-200">
                  <span>Line-item subtotal</span>
                  <span>{formatINR(Math.round((quoteItems.reduce((sum, item) => sum + Number(item.amount || 0), 0) + Number.EPSILON) * 100) / 100)}</span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setSelectedBookingForQuote(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={quoteSaving}
                  className="px-5 py-2.5 text-xs font-bold bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-xl shadow-xs"
                >
                  {quoteSaving ? 'Saving…' : 'Generate & Send Quotation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
