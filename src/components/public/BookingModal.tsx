import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { normalizeIndianMobile } from '../../utils/indianMobile.ts';
import { SERVICE_AREAS } from '../../data/companyDetails';
import { getPublicBookableServices, resolveBookableServiceId } from '../../utils/publicServices.ts';
import confetti from 'canvas-confetti';
import {
  X,
  FileText,
  MapPin,
  Phone,
  Mail,
  User,
  CheckCircle,
  AlertCircle,
  Sparkles,
} from 'lucide-react';

export const BookingModal: React.FC = () => {
  const {
    isBookingModalOpen,
    setIsBookingModalOpen,
    closeBookingModal,
    preselectedServiceId,
    services,
    addTelegramLead,
  } = useApp();

  const publicServices = useMemo(() => getPublicBookableServices(services), [services]);
  const [serviceId, setServiceId] = useState<string>(publicServices[0]?.id || 'general');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('+91 ');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [serviceArea, setServiceArea] = useState('Noida');
  const [preferredDate, setPreferredDate] = useState('');
  const [preferredTimeSlot, setPreferredTimeSlot] = useState('09:00 AM - 12:00 PM');
  const [urgency, setUrgency] = useState<'Standard' | 'Urgent (Within 24 Hrs)' | 'Emergency'>('Standard');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submissionInFlightRef = useRef(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedRequestReference, setSubmittedRequestReference] = useState<string | null>(null);
  const today = new Date();
  const minPreferredDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  useEffect(() => {
    setServiceId((currentServiceId) => resolveBookableServiceId(services, preselectedServiceId, currentServiceId));
  }, [services, preselectedServiceId]);

  if (!isBookingModalOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submissionInFlightRef.current || isSubmitting) return;
    const normalizedName = customerName.trim();
    const normalizedAddress = customerAddress.trim();
    if (!normalizedName) {
      setSubmitError('Enter your full name or company name.');
      return;
    }
    if (!normalizedAddress) {
      setSubmitError('Enter a valid site or delivery address.');
      return;
    }

    const normalizedPhone = normalizeIndianMobile(customerPhone);
    if (!normalizedPhone) {
      setSubmitError('Enter a valid 10-digit Indian mobile number starting with 6, 7, 8 or 9.');
      return;
    }
    const selectedSrv = publicServices.find((s) => s.id === serviceId);
    if (serviceId !== 'general' && !selectedSrv) {
      setSubmitError('Selected service is no longer available. Please choose another option.');
      return;
    }

    submissionInFlightRef.current = true;
    setIsSubmitting(true);
    setSubmitError('');
    try {
      const requestDetails = [
        `Site address: ${customerAddress.trim()}`,
        `Preferred inspection: ${preferredDate || 'Date to be confirmed'}; ${preferredTimeSlot}`,
        `Urgency requested: ${urgency}`,
        customerEmail.trim() ? `Email: ${customerEmail.trim()}` : '',
        description.trim() ? `Requirement details: ${description.trim()}` : '',
      ].filter(Boolean).join('\n');

      const lead = await addTelegramLead({
        name: normalizedName,
        phone: normalizedPhone,
        serviceRequired: selectedSrv?.name || 'General Project Enquiry',
        location: `${normalizedAddress}, ${serviceArea}`,
        budget: '',
        initialMessage: requestDetails,
      });

      confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
      setSubmittedRequestReference(`KK-ENQ-${lead.id.slice(0, 8).toUpperCase()}`);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Unable to submit your request. Please try again.');
    } finally {
      submissionInFlightRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    closeBookingModal();
    setSubmittedRequestReference(null);
    setSubmitError('');
  };

  return (
    <div className="kk-modal-backdrop kk-booking-backdrop fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="kk-modal-dialog kk-booking-dialog bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-6 animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="kk-modal-header kk-booking-header bg-slate-900 text-white p-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-600 rounded-xl">
              <FileText className="w-6 h-6 text-white" />
            </div>
            <div>
              <h3 className="font-bold text-lg">Request a Project Quotation</h3>
              <p className="text-xs text-slate-400">
                Share your requirements; scope, availability and pricing are confirmed after review.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close quotation enquiry"
            onClick={handleClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {submittedRequestReference ? (
          <div className="p-8 text-center space-y-4">
            <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
              <CheckCircle className="w-10 h-10" />
            </div>
            <h4 className="text-xl font-extrabold text-slate-900">
              Enquiry Received Successfully!
            </h4>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Your enquiry reference is{' '}
              <strong className="font-mono text-blue-700 font-bold bg-blue-50 px-2.5 py-1 rounded-md border border-blue-200">
                {submittedRequestReference}
              </strong>
              . This is an enquiry reference, not a confirmed booking or appointment. Our team will review your details and contact you to confirm the next steps.
            </p>

            <div className="pt-4">
              <button
                onClick={handleClose}
                className="w-full sm:w-auto bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold px-6 py-2.5 rounded-xl text-sm transition-all cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-5">
            {submitError && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}
            {/* Service & Urgency */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Service Required *
                </label>
                <select
                  value={serviceId}
                  onChange={(e) => setServiceId(e.target.value)}
                  className="w-full text-sm border border-slate-300 rounded-xl px-3.5 py-2.5 focus:outline-hidden focus:border-blue-600 bg-white"
                  required
                >
                  <option value="general">General project enquiry / service not listed</option>
                  {publicServices.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.category}: {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Timeline / Urgency
                </label>
                <select
                  value={urgency}
                  onChange={(e) => setUrgency(e.target.value as any)}
                  className="w-full text-sm border border-slate-300 rounded-xl px-3.5 py-2.5 focus:outline-hidden focus:border-blue-600 bg-white"
                >
                  <option value="Standard">Standard</option>
                  <option value="Urgent (Within 24 Hrs)">Urgent (requested within 24 hours)</option>
                  <option value="Emergency">Emergency (subject to availability)</option>
                </select>
              </div>
            </div>

            {publicServices.find((service) => service.id === serviceId)?.priceOnRequest && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
                <strong className="block">Price on Request</strong>
                Final pricing will be shared after property details, location, and verification. No price is assumed in this enquiry.
              </div>
            )}

            {/* Customer Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Full Name / Company Name *
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="text"
                    required
                    placeholder="e.g. Ramesh Kumar"
                    maxLength={120}
                    autoComplete="name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full text-sm border border-slate-300 rounded-xl pl-10 pr-3.5 py-2.5 focus:outline-hidden focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Phone Number *
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="tel"
                    inputMode="tel"
                    maxLength={20}
                    required
                    placeholder="Enter 10-digit mobile number"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full text-sm border border-slate-300 rounded-xl pl-10 pr-3.5 py-2.5 focus:outline-hidden focus:border-blue-600 font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Email & Service Area */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="email"
                    placeholder="name@company.com"
                    maxLength={254}
                    autoComplete="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    className="w-full text-sm border border-slate-300 rounded-xl pl-10 pr-3.5 py-2.5 focus:outline-hidden focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Project Region / Location *
                </label>
                <select
                  value={serviceArea}
                  onChange={(e) => setServiceArea(e.target.value)}
                  className="w-full text-sm border border-slate-300 rounded-xl px-3.5 py-2.5 focus:outline-hidden focus:border-blue-600 bg-white"
                >
                  {SERVICE_AREAS.map((a, i) => (
                    <option key={i} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Site Address */}
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Site / Delivery Address *
              </label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  required
                  placeholder="Plot/Flat No, Sector, Landmark, Pin code"
                  maxLength={180}
                  autoComplete="street-address"
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  className="w-full text-sm border border-slate-300 rounded-xl pl-10 pr-3.5 py-2.5 focus:outline-hidden focus:border-blue-600"
                />
              </div>
            </div>

            {/* Date & Time Slot */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Preferred Inspection Date
                </label>
                <input
                  type="date"
                  min={minPreferredDate}
                  value={preferredDate}
                  onChange={(e) => setPreferredDate(e.target.value)}
                  className="w-full text-sm border border-slate-300 rounded-xl px-3.5 py-2.5 focus:outline-hidden focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Preferred Time Window
                </label>
                <select
                  value={preferredTimeSlot}
                  onChange={(e) => setPreferredTimeSlot(e.target.value)}
                  className="w-full text-sm border border-slate-300 rounded-xl px-3.5 py-2.5 focus:outline-hidden focus:border-blue-600 bg-white"
                >
                  <option value="09:00 AM - 12:00 PM">Morning (09:00 AM - 12:00 PM)</option>
                  <option value="12:00 PM - 03:00 PM">Afternoon (12:00 PM - 03:00 PM)</option>
                  <option value="03:00 PM - 06:00 PM">Evening (03:00 PM - 06:00 PM)</option>
                </select>
              </div>
            </div>

            {/* Project Scope Description & Budget */}
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Detailed Requirement & Dimension Specifications
              </label>
              <textarea
                rows={3}
                maxLength={1200}
                placeholder="e.g. Need 20x10 Porta Cabin with 2 windows and AC cut-out, or MS gate 16ft width with Italian automation motor..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded-xl p-3 focus:outline-hidden focus:border-blue-600 resize-none"
              ></textarea>
            </div>

            {/* Submit Bar */}
            <div className="pt-2 flex items-center justify-between">
              <div className="text-xs text-slate-500 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-500" />
                <span>Request is saved after server confirmation</span>
              </div>
              <button
                type="submit"
                disabled={isSubmitting}
                className="bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold px-6 py-3 rounded-xl text-sm shadow-md hover:shadow-lg transition-all cursor-pointer flex items-center gap-2"
              >
                <span>{isSubmitting ? 'Submitting...' : 'Submit Enquiry'}</span>
                <CheckCircle className="w-4 h-4" />
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
