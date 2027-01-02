import React from 'react';
import { useApp } from '../../context/AppContext';
import { ManagedPageContentView } from './ManagedPageContent';
import { getCredentialFreeHttpsImageUrl } from '../../utils/safeImageUrl';
import {
  FileText,
  Compass,
  FileCheck2,
  CheckCircle,
  Truck,
  ArrowRight,
} from 'lucide-react';

export const HowItWorks: React.FC = () => {
  const { setIsBookingModalOpen, siteContent } = useApp();
  const managedPage = siteContent.managedPages?.['how-it-works'];
  const hasManagedSteps = (managedPage?.blocks.length ?? 0) > 0;
  const managedSteps = (managedPage?.blocks ?? []).filter((step) => step.active !== false && (step.title.trim() || step.body.trim() || step.imageUrl.trim()));

  const steps = [
    {
      num: '01',
      title: 'Submit Requirement or Chat',
      desc: 'Choose a service or property category, then share the location and details of your requirement.',
      icon: <FileText className="w-6 h-6 text-blue-600" />,
    },
    {
      num: '02',
      title: 'Requirement Review',
      desc: 'The team reviews the information and may request further details or coordinate a site visit, subject to project needs and availability.',
      icon: <Compass className="w-6 h-6 text-indigo-600" />,
    },
    {
      num: '03',
      title: 'Written Quotation',
      desc: 'Review the proposed scope, specifications, applicable taxes, pricing and commercial terms before confirming.',
      icon: <FileCheck2 className="w-6 h-6 text-amber-600" />,
    },
    {
      num: '04',
      title: 'Project Execution & Handover',
      desc: 'After approval, the work is arranged according to the agreed scope, schedule and written terms.',
      icon: <Truck className="w-6 h-6 text-emerald-600" />,
    },
  ];

  return (
    <>
    <section className="kk-content-section kk-process-section py-20 bg-white border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-16 space-y-3">
          <span className="text-xs font-bold text-blue-700 uppercase tracking-widest bg-blue-50 px-3 py-1 rounded-full">
            Transparent Workflow
          </span>
          <h2 className="text-3xl sm:text-4xl font-black text-slate-900 tracking-tight">
            {managedPage?.title?.trim() || 'How KlickKar Works'}
          </h2>
          <p className="text-sm text-slate-600">
            {managedPage?.introduction?.trim() || 'From the first enquiry to the agreed next steps, the process is based on clear requirements and written confirmation.'}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 relative">
          {hasManagedSteps ? managedSteps.map((step, idx) => {
            const imageUrl = getCredentialFreeHttpsImageUrl(step.imageUrl);
            return <article key={step.id} className="kk-process-card overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-6 shadow-xs transition-all hover:border-blue-300 hover:shadow-md">
              {imageUrl && <img src={imageUrl} alt={step.imageAlt || step.title || 'Process step image'} loading="lazy" decoding="async" className="mb-4 h-36 w-full rounded-xl object-cover" />}
              <span className="text-3xl font-black font-mono text-slate-300">{String(idx + 1).padStart(2, '0')}</span>
              {step.title.trim() && <h3 className="mt-3 text-base font-bold text-slate-900">{step.title}</h3>}
              {step.body.trim() && <p className="mt-2 text-xs leading-relaxed text-slate-600">{step.body}</p>}
            </article>;
          }) : steps.map((step, idx) => (
            <div
              key={idx}
              className="kk-process-card bg-slate-50 rounded-2xl p-6 border border-slate-200 relative flex flex-col justify-between hover:border-blue-300 transition-all shadow-xs hover:shadow-md"
            >
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="p-3 bg-white rounded-xl shadow-xs border border-slate-200">
                    {step.icon}
                  </div>
                  <span className="text-3xl font-black font-mono text-slate-300">
                    {step.num}
                  </span>
                </div>

                <h3 className="text-base font-bold text-slate-900 mb-2">
                  {step.title}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {step.desc}
                </p>
              </div>

              <div className="pt-4 mt-4 border-t border-slate-200/60 flex items-center gap-1.5 text-xs text-blue-600 font-semibold">
                <span>Step {idx + 1} of 4</span>
                <CheckCircle className="w-3.5 h-3.5 text-emerald-500" />
              </div>
            </div>
          ))}
        </div>

        <div className="mt-12 text-center">
          <button
            onClick={() => setIsBookingModalOpen(true)}
            className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-3 rounded-xl text-sm shadow-md transition-all cursor-pointer"
          >
            <span>Send a Project Enquiry</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </section>
    <ManagedPageContentView content={managedPage} showCards={false} />
    </>
  );
};
