import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { ASSETS, OFFICIAL_COMPANY_DETAILS } from '../../data/companyDetails';
import { ArrowRight, PhoneCall, Send, Video } from 'lucide-react';
import { getCredentialFreeHttpsImageUrl } from '../../utils/safeImageUrl';
import { ManagedPageContentView } from './ManagedPageContent';

export const Hero: React.FC = () => {
  const { setIsBookingModalOpen, setIsTelegramModalOpen, siteContent, openAuthModal, setActiveNav } = useApp();
  const [showVideoModal, setShowVideoModal] = useState(false);
  const managedPage = siteContent.managedPages?.home;
  const heroImageUrl = getCredentialFreeHttpsImageUrl(managedPage?.heroImageUrl ?? '');

  return (
    <>
    <div className="kk-hero-shell relative overflow-hidden bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950 text-white">
      {heroImageUrl && <img src={heroImageUrl} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover opacity-20" />}
      <div className="pointer-events-none absolute inset-0 opacity-10 bg-[radial-gradient(#38bdf8_1px,transparent_1px)] [background-size:24px_24px]" />
      <div className="kk-hero-inner relative z-10 mx-auto max-w-7xl px-4 pb-20 pt-12 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-blue-500/40 bg-blue-900/50 px-3.5 py-1.5 text-xs text-blue-200">
            <span className="h-2 w-2 rounded-full bg-sky-400" />
            <span className="font-semibold">{siteContent?.announcementBar || 'KlickKar • Engineering & Property Enquiries'}</span>
          </div>
          <button onClick={() => setShowVideoModal(true)} className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs text-sky-300 transition-all hover:bg-slate-800 hover:text-white">
            <Video className="h-3.5 w-3.5 text-rose-400" /><span>Watch Brand Story</span>
          </button>
        </div>
        <div className="mb-8 grid grid-cols-1 gap-3 sm:grid-cols-2" aria-label="Explore KlickKar business areas">
          <button type="button" onClick={() => setActiveNav('prefabrication')} className="kk-hero-shortcut group flex items-center justify-between gap-4 rounded-2xl border border-sky-400/40 bg-sky-950/50 px-5 py-4 text-left transition-colors hover:bg-sky-900/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300">
            <span><span className="block text-sm font-extrabold text-white">Infra &amp; Prefab Cabins</span><span className="mt-1 block text-xs text-sky-200">Prefabrication, fabrication and automation enquiries</span></span>
            <ArrowRight className="h-5 w-5 shrink-0 text-sky-300 transition-transform group-hover:translate-x-1" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setActiveNav('klickkar-property')} className="kk-hero-shortcut group flex items-center justify-between gap-4 rounded-2xl border border-emerald-400/40 bg-emerald-950/50 px-5 py-4 text-left transition-colors hover:bg-emerald-900/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300">
            <span><span className="block text-sm font-extrabold text-white">Explore Properties for Sale</span><span className="mt-1 block text-xs text-emerald-200">Residential, commercial, industrial and land listings</span></span>
            <ArrowRight className="h-5 w-5 shrink-0 text-emerald-300 transition-transform group-hover:translate-x-1" aria-hidden="true" />
          </button>
        </div>
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <div className="space-y-2">
              <span className="block text-xs font-extrabold uppercase tracking-widest text-rose-400">{managedPage?.eyebrow?.trim() || siteContent?.heroTagline || 'NO FIKAR • JUST CLICK KAR'}</span>
              <h1 className="text-3xl font-black leading-tight tracking-tight text-white sm:text-4xl lg:text-5xl">{managedPage?.title?.trim() || siteContent?.heroHeadline || 'Engineering Solutions & Property Enquiries'}</h1>
            </div>
            <p className="max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">{managedPage?.introduction?.trim() || siteContent?.heroSubheadline || 'Explore KlickKar services and property listings. Share your requirements to receive details and a quotation based on the confirmed project scope.'}</p>
            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
              {['Prefab & Porta Cabins','Metal Fabrication','Gate Automation','Security Systems','Renovation & Construction','Property Listings'].map(item => <div key={item} className="flex items-center rounded-lg border border-slate-700/60 bg-slate-800/60 px-3 py-2 text-slate-200">{item}</div>)}
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button onClick={() => setIsBookingModalOpen(true)} className="flex cursor-pointer items-center gap-2 rounded-xl bg-blue-600 px-6 py-3.5 text-sm font-extrabold text-white shadow-lg transition-all hover:bg-blue-500"><span>Request Project Quotation</span><ArrowRight className="h-4 w-4" /></button>
              <button type="button" onClick={() => openAuthModal('customer')} className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-600 bg-slate-800 px-5 py-3.5 text-sm font-bold text-white transition-all hover:bg-slate-700"><span aria-hidden="true">👤</span><span>Customer Login</span></button>
              <button onClick={() => setIsTelegramModalOpen(true)} className="flex cursor-pointer items-center gap-2 rounded-xl bg-[#229ED9] px-5 py-3.5 text-sm font-bold text-white shadow-md transition-all hover:bg-[#1E88E5]"><Send className="h-4 w-4" /><span>Enquiry Assistant</span></button>
              <a href={`tel:${OFFICIAL_COMPANY_DETAILS.phone.replace(/\s+/g, '')}`} className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/90 px-4 py-3.5 text-sm font-semibold text-slate-300 transition-all hover:bg-slate-800"><PhoneCall className="h-4 w-4 text-emerald-400" /><span>Call {OFFICIAL_COMPANY_DETAILS.phone}</span></a>
            </div>
          </div>
          <div className="space-y-4 lg:col-span-5">
            <div className="kk-hero-feature-card relative overflow-hidden rounded-2xl border border-slate-700 bg-slate-800/90 p-5 shadow-2xl">
              <div className="mb-4 flex items-center gap-4">
                <img src={ASSETS.mascotTools} alt="KlickKar brand mascot" className="h-20 w-20 rounded-xl border border-slate-600 bg-white/10 object-contain p-1" />
                <div><div className="font-mono text-xs font-bold text-sky-400">HOW IT WORKS</div><h2 className="mt-1 text-base font-bold text-white">Start with your requirement</h2><p className="mt-1 text-xs text-slate-400">Project details are reviewed before scope and pricing are confirmed.</p></div>
              </div>
              <ol className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/80 p-4 text-xs text-slate-300">
                <li className="flex gap-3"><span className="font-mono font-bold text-sky-400">01</span><span>Choose a service or property category.</span></li>
                <li className="flex gap-3"><span className="font-mono font-bold text-sky-400">02</span><span>Share the location and details of your enquiry.</span></li>
                <li className="flex gap-3"><span className="font-mono font-bold text-sky-400">03</span><span>Review the written scope, timeline and quotation.</span></li>
              </ol>
            </div>
            <div className="rounded-xl border border-slate-700 bg-slate-900/70 p-4 text-xs text-slate-400">Billing entity: <span className="font-semibold text-slate-200">{OFFICIAL_COMPANY_DETAILS.legalEntity}</span></div>
          </div>
        </div>
      </div>
      {showVideoModal && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"><div className="relative w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl"><div className="flex items-center justify-between border-b border-slate-800 pb-3"><h3 className="flex items-center gap-2 text-sm font-bold text-white"><Video className="h-4 w-4 text-rose-500" /><span>KlickKar Brand Story</span></h3><button onClick={() => setShowVideoModal(false)} aria-label="Close brand story" className="cursor-pointer rounded-lg p-1 text-slate-400 hover:text-white">✕</button></div><div className="mt-4 flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-black"><video src={ASSETS.introVideo} controls autoPlay className="h-full w-full object-contain">Your browser does not support the video tag.</video></div></div></div>}
    </div>
    <ManagedPageContentView content={managedPage} showHeroImage={false} />
    </>
  );
};
