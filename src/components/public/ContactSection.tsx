import React, { useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { ManagedPageContentView } from './ManagedPageContent';
import { OFFICIAL_COMPANY_DETAILS, ASSETS } from '../../data/companyDetails';
import { normalizeIndianMobile } from '../../utils/indianMobile.ts';
import {
  MapPin,
  Phone,
  Mail,
  ExternalLink,
  Send,
  CheckCircle,
  Clock,
} from 'lucide-react';

export const ContactSection: React.FC = () => {
  const { addTelegramLead, siteContent } = useApp();
  const managedPage = siteContent.managedPages?.contact;

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+91 ');
  const [location, setLocation] = useState('');
  const [service, setService] = useState('Prefabrication (Porta Cabin / Container Office)');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submissionInFlightRef = useRef(false);
  const [submitError, setSubmitError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || submissionInFlightRef.current) return;
    const normalizedName = name.trim();
    const normalizedLocation = location.trim();
    if (!normalizedName) {
      setSubmitError('Enter your name.');
      return;
    }
    if (!normalizedLocation) {
      setSubmitError('Enter your project or site location.');
      return;
    }

    const normalizedPhone = normalizeIndianMobile(phone);
    if (!normalizedPhone) {
      setSubmitError('Enter a valid 10-digit Indian mobile number starting with 6, 7, 8 or 9.');
      return;
    }
    submissionInFlightRef.current = true;
    setSubmitting(true);
    setSubmitError('');
    try {
      await addTelegramLead({
        name: normalizedName,
        phone: normalizedPhone,
        serviceRequired: service,
        location: normalizedLocation,
        budget: 'Not specified',
        initialMessage: message,
      });
      setSubmitted(true);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Unable to submit your enquiry. Please try again.');
    } finally {
      submissionInFlightRef.current = false;
      setSubmitting(false);
    }
  };

  const resetContactForm = () => {
    setName('');
    setPhone('+91 ');
    setLocation('');
    setService('Prefabrication (Porta Cabin / Container Office)');
    setMessage('');
    setSubmitError('');
    setSubmitted(false);
  };

  return (
    <>
    <section id="contact-section" className="kk-content-section kk-contact-section py-20 bg-slate-100 border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-16 space-y-3">
          <span className="text-xs font-bold text-blue-700 uppercase tracking-widest bg-blue-50 px-3 py-1 rounded-full">
            {managedPage?.eyebrow?.trim() || 'Connect With KlickKar'}
          </span>
          <h2 className="text-3xl sm:text-4xl font-black text-slate-900 tracking-tight">
            {managedPage?.title?.trim() || 'Contact KlickKar.com'}
          </h2>
          <p className="text-sm text-slate-600">
            {managedPage?.introduction?.trim() || "KlickKar's registered office is in Noida. Service availability is reviewed against the project location and confirmed scope."}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Contact Info & Map Card */}
          <div className="kk-contact-panel lg:col-span-5 bg-white p-6 sm:p-8 rounded-2xl shadow-sm border border-slate-200 space-y-6">
            <div className="border-b border-slate-100 pb-4">
              <h3 className="text-lg font-bold text-slate-900">
                {OFFICIAL_COMPANY_DETAILS.companyName}
              </h3>
              <p className="text-xs text-slate-500 font-semibold">
                {OFFICIAL_COMPANY_DETAILS.legalEntity}
              </p>
            </div>

            <div className="space-y-4 text-xs">
              <div className="flex items-start gap-3">
                <div className="p-2 bg-rose-50 text-rose-600 rounded-lg shrink-0 mt-0.5">
                  <MapPin className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-slate-900">Registered Corporate Office:</div>
                  <div className="text-slate-600 mt-0.5 leading-relaxed">
                    {OFFICIAL_COMPANY_DETAILS.address}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg shrink-0">
                  <Phone className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-slate-900">Phone:</div>
                  <a
                    href={`tel:${OFFICIAL_COMPANY_DETAILS.phone.replace(/\s+/g, '')}`}
                    className="text-blue-600 hover:underline font-semibold"
                  >
                    {OFFICIAL_COMPANY_DETAILS.phone}
                  </a>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="p-2 bg-blue-50 text-blue-600 rounded-lg shrink-0">
                  <Mail className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-slate-900">Official Email:</div>
                  <a
                    href={`mailto:${OFFICIAL_COMPANY_DETAILS.email}`}
                    className="text-slate-700 hover:text-blue-600 font-semibold"
                  >
                    {OFFICIAL_COMPANY_DETAILS.email}
                  </a>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="p-2 bg-amber-50 text-amber-600 rounded-lg shrink-0">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-slate-900">Response availability:</div>
                  <div className="text-slate-600">
                    Please contact the team to confirm current availability and response hours.
                  </div>
                </div>
              </div>
            </div>

            {/* Public business profile link */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-slate-500">Google Business:</span>
                <a
                  href={OFFICIAL_COMPANY_DETAILS.googleProfileUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-blue-600 hover:underline font-semibold flex items-center gap-1"
                >
                  <span>Open profile</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          </div>

          {/* Right: Instant Direct Message Form */}
          <div className="kk-contact-form lg:col-span-7 bg-white p-6 sm:p-8 rounded-2xl shadow-sm border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900 mb-2">
              Send a Project Enquiry to KlickKar
            </h3>
            <p className="text-xs text-slate-500 mb-6">
              Submit your details to record a website enquiry for the KlickKar team. No email or Telegram notification is sent yet.
            </p>

            {submitted ? (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-6 text-center space-y-3">
                <CheckCircle className="w-10 h-10 text-emerald-600 mx-auto" />
                <h4 className="font-bold text-emerald-900 text-base">
                  Enquiry Submitted Successfully
                </h4>
                <p className="text-xs text-emerald-700">
                  Your enquiry has been saved to the website enquiry database. The team can review it in Admin → Real Estate Enquiries / Leads.
                </p>
                <button
                  onClick={resetContactForm}
                  className="text-xs text-emerald-800 underline font-semibold cursor-pointer pt-2"
                >
                  Send another inquiry
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                      Your Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Sunil Narang"
                      maxLength={120}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full text-xs sm:text-sm border border-slate-300 rounded-xl px-3.5 py-2.5 focus:outline-hidden focus:border-blue-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                      Phone Number *
                    </label>
                    <input
                      type="tel"
                      inputMode="tel"
                      maxLength={16}
                      required
                      placeholder="+91 96546 10640"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full text-xs sm:text-sm border border-slate-300 rounded-xl px-3.5 py-2.5 focus:outline-hidden focus:border-blue-600 font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                    Select Required Work
                  </label>
                  <select
                    value={service}
                    onChange={(e) => setService(e.target.value)}
                    className="w-full text-xs sm:text-sm border border-slate-300 rounded-xl px-3.5 py-2.5 focus:outline-hidden focus:border-blue-600 bg-white"
                  >
                    <option value="Prefabrication (Porta Cabin / Container Office)">
                      Prefabrication (Porta Cabin / Container Office)
                    </option>
                    <option value="Fabrication (MS/SS Gate, Railings, Tin Shed)">
                      Fabrication (MS/SS Gate, Railings, Tin Shed)
                    </option>
                    <option value="Smart Gate Automation / Boom Barrier">
                      Smart Gate Automation / Boom Barrier
                    </option>
                    <option value="CCTV Surveillance / Security Systems">
                      CCTV Surveillance / Security Systems
                    </option>
                    <option value="Renovation & Civil Turnkey Work">
                      Renovation & Civil Turnkey Work
                    </option>
                    <option value="Annual Maintenance Contract (AMC)">
                      Annual Maintenance Contract (AMC)
                    </option>
                    <option value="KlickKar Industrial Property">
                      KlickKar Industrial Property
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                    Project / Site Location *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={240}
                    placeholder="e.g. Sector 62, Noida"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full text-xs sm:text-sm border border-slate-300 rounded-xl px-3.5 py-2.5 focus:outline-hidden focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                    Describe Project Details
                  </label>
                  <textarea
                    rows={4}
                    maxLength={2000}
                    placeholder="Enter site location, dimensions, timeline..."
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    className="w-full text-xs sm:text-sm border border-slate-300 rounded-xl p-3 focus:outline-hidden focus:border-blue-600 resize-none"
                  ></textarea>
                </div>

                {submitError && <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">{submitError}</p>}
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold py-3 rounded-xl text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>{submitting ? 'Submitting...' : 'Send Direct Inquiry'}</span>
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
    <ManagedPageContentView content={managedPage} />
    </>
  );
};
