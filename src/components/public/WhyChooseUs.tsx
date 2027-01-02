import React from 'react';
import { OFFICIAL_COMPANY_DETAILS } from '../../data/companyDetails';
import { useApp } from '../../context/AppContext';
import { ManagedPageContentView } from './ManagedPageContent';
import { getCredentialFreeHttpsImageUrl } from '../../utils/safeImageUrl';
import { Building2, ClipboardList, FileCheck, Home, MessageCircle, ShieldCheck } from 'lucide-react';

const points = [
  { title: 'Clear project enquiries', description: 'Share the category, location and requirements so the scope can be reviewed before a quotation is prepared.', icon: ClipboardList },
  { title: 'Written quotation', description: 'Specifications, inclusions, exclusions, timelines and commercial terms should be reviewed in the written quotation.', icon: FileCheck },
  { title: 'Company details', description: 'The registered legal entity and statutory identifiers are available in the company information section.', icon: Building2 },
  { title: 'Service categories', description: 'Explore prefabrication, fabrication, automation, security and other listed service categories.', icon: ShieldCheck },
  { title: 'Property enquiries', description: 'Browse published property listings and confirm availability and details before making a decision.', icon: Home },
  { title: 'Enquiry follow-up', description: 'Use the available contact channels to share additional information about your enquiry.', icon: MessageCircle },
];

export const WhyChooseUs: React.FC = () => {
  const { siteContent } = useApp();
  const managedPage = siteContent.managedPages?.['why-choose-us'];
  const hasManagedProofPoints = (managedPage?.blocks.length ?? 0) > 0;
  const managedProofPoints = (managedPage?.blocks ?? []).filter((point) => point.active !== false && (point.title.trim() || point.body.trim() || point.imageUrl.trim()));
  return (
  <>
  <section className="kk-content-section kk-why-section relative overflow-hidden bg-slate-900 py-20 text-white">
    <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-4">
          <span className="rounded-full border border-blue-800 bg-blue-950 px-3 py-1 text-xs font-bold uppercase tracking-widest text-blue-300">{managedPage?.eyebrow?.trim() || 'KlickKar'}</span>
          <h2 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">{managedPage?.title?.trim() || 'A clearer way to start your enquiry'}</h2>
          <p className="text-sm leading-relaxed text-slate-300">{managedPage?.introduction?.trim() || 'Review the relevant category, share your requirements and confirm the agreed scope in writing before proceeding.'}</p>
          <div className="kk-company-detail-card rounded-2xl border border-slate-700 bg-slate-800/80 p-5">
            <div className="flex items-center gap-3"><Building2 className="h-6 w-6 shrink-0 text-sky-400" /><div><div className="text-xs font-bold uppercase tracking-wide text-sky-300">Registered legal entity</div><div className="mt-1 text-sm font-bold text-white">{OFFICIAL_COMPANY_DETAILS.legalEntity}</div></div></div>
            <div className="mt-4 space-y-2 border-t border-slate-700 pt-4 text-xs">
              <div className="flex justify-between gap-3"><span className="text-slate-400">CIN</span><span className="font-mono text-slate-200">{OFFICIAL_COMPANY_DETAILS.cin}</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-400">GSTIN</span><span className="font-mono text-slate-200">{OFFICIAL_COMPANY_DETAILS.gstin}</span></div>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-8">
          {hasManagedProofPoints ? managedProofPoints.map((point) => {
            const imageUrl = getCredentialFreeHttpsImageUrl(point.imageUrl);
            return <article key={point.id} className="kk-proof-card space-y-3 rounded-xl border border-slate-700 bg-slate-800/60 p-5">
              {imageUrl && <img src={imageUrl} alt={point.imageAlt || point.title || 'KlickKar information image'} loading="lazy" decoding="async" className="h-36 w-full rounded-lg object-cover" />}
              {point.title.trim() && <h3 className="text-sm font-bold text-white">{point.title}</h3>}
              {point.body.trim() && <p className="text-xs leading-relaxed text-slate-300">{point.body}</p>}
            </article>;
          }) : points.map(({ title, description, icon: Icon }) => <article key={title} className="kk-proof-card space-y-3 rounded-xl border border-slate-700 bg-slate-800/60 p-5"><div className="flex items-center gap-3"><div className="rounded-lg bg-slate-700/70 p-2"><Icon className="h-5 w-5 text-sky-300" /></div><h3 className="text-sm font-bold text-white">{title}</h3></div><p className="text-xs leading-relaxed text-slate-300">{description}</p></article>)}
        </div>
      </div>
    </div>
  </section>
  <ManagedPageContentView content={managedPage} showCards={false} />
  </>
  );
};
