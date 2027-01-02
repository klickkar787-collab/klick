import React from 'react';
import { useApp } from '../../context/AppContext';
import { ServiceItem } from '../../types';
import { formatINR } from '../../utils/gstHelper';
import { getServiceVisualUrl } from '../../utils/serviceVisuals';
import { getServicePageContent } from '../../utils/servicePageContent';
import type { ManagedSitePageKey } from '../../types';
import { getCredentialFreeHttpsImageUrl } from '../../utils/safeImageUrl';
import { ManagedPageContentView } from './ManagedPageContent';
import { ArrowRight, CheckCircle2, ClipboardList } from 'lucide-react';

interface ServiceDetailProps {
  categoryKey: string;
  serviceId?: string;
}

const CATEGORY_LABELS: Record<string, string> = {
  prefabrication: 'Prefabrication',
  fabrication: 'Fabrication',
  automation: 'Automation',
  security: 'Security',
  renovation: 'Renovation',
  construction: 'Construction',
  maintenance: 'Maintenance',
};

function getPublishedServices(services: ServiceItem[], categoryKey: string): ServiceItem[] {
  const category = CATEGORY_LABELS[categoryKey] || categoryKey;
  return services.filter((service) => service.published !== false &&
    service.category.trim().toLowerCase() === category.trim().toLowerCase());
}

function servicePrice(service: ServiceItem): string {
  return service.priceOnRequest || !Number.isFinite(service.basePrice) || service.basePrice <= 0
    ? 'Price on Request'
    : formatINR(service.basePrice);
}

export const ServiceDetailView: React.FC<ServiceDetailProps> = ({ categoryKey, serviceId }) => {
  const { services, openBookingForService, setIsBookingModalOpen, setActiveNav, siteContent } = useApp();
  const category = CATEGORY_LABELS[categoryKey] || categoryKey;
  const categoryServices = getPublishedServices(services, categoryKey);
  const service = serviceId
    ? services.find((item) => item.id === serviceId && item.published !== false)
    : undefined;
  const isCategoryPage = !serviceId;
  const pageContent = service ? getServicePageContent(service) : undefined;
  const pageTitle = service?.name || (categoryKey === 'services' ? 'Services' : category);
  const managedPageKeyByCategory: Partial<Record<string, ManagedSitePageKey>> = {
    services: 'services', prefabrication: 'prefabrication', fabrication: 'fabrication', automation: 'automation',
    security: 'security', maintenance: 'maintenance', renovation: 'renovation', construction: 'construction',
  };
  const managedPageKey = !serviceId ? managedPageKeyByCategory[categoryKey] : undefined;
  const managedPage = managedPageKey ? siteContent.managedPages?.[managedPageKey] : undefined;
  const managedHeroImage = getCredentialFreeHttpsImageUrl(managedPage?.heroImageUrl ?? '');
  const publicPageTitle = managedPage?.title?.trim() || pageTitle;

  React.useEffect(() => {
    const previousTitle = document.title;
    const descriptionMeta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const previousDescription = descriptionMeta?.content ?? null;
    document.title = `${publicPageTitle} | KlickKar`;
    if (descriptionMeta) {
      descriptionMeta.content = service?.description ||
        `Explore published ${pageTitle.toLowerCase()} options and request a quotation from KlickKar.`;
    }
    return () => {
      document.title = previousTitle;
      if (descriptionMeta && previousDescription !== null) descriptionMeta.content = previousDescription;
    };
  }, [publicPageTitle, service?.description]);

  const requestQuote = (item?: ServiceItem) => {
    if (item) openBookingForService(item.id);
    else setIsBookingModalOpen(true);
  };

  const openServiceDetails = (id: string) => {
    window.history.pushState(null, '', `#service/${encodeURIComponent(id)}`);
    window.dispatchEvent(new Event('hashchange'));
    setActiveNav(`service:${id}`);
  };

  return (
    <div className="kk-service-page min-h-screen bg-slate-50">
      <section className="kk-public-hero kk-service-hero relative overflow-hidden bg-slate-950 px-4 py-14 text-white sm:py-20">
        {managedHeroImage && <img src={managedHeroImage} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover opacity-20" />}
        <div className="kk-public-hero-content relative z-10 mx-auto max-w-7xl">
          <button type="button" onClick={() => {
            if (service?.category) {
              const categoryRoute = `#services-category/${encodeURIComponent(service.category)}`;
              window.history.replaceState(null, '', categoryRoute);
              window.dispatchEvent(new Event('hashchange'));
              setActiveNav(`services-category:${service.category}`);
            } else {
              window.history.replaceState(null, '', window.location.pathname + window.location.search);
              window.dispatchEvent(new Event('hashchange'));
              setActiveNav('services');
            }
          }} className="mb-3 text-xs font-bold text-sky-300 hover:text-white">← Back to Services</button>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-300">{managedPage?.eyebrow?.trim() || 'KlickKar Services'}</p>
          <h1 className="mt-3 text-3xl font-black sm:text-5xl">{publicPageTitle}</h1>
          <p className="mt-4 max-w-3xl text-sm leading-relaxed text-slate-300 sm:text-base">
            {managedPage?.introduction?.trim() || pageContent?.description || `Explore published ${category.toLowerCase()} services. Compare the available scope and share your requirements for a quotation based on the confirmed project details.`}
          </p>
        </div>
      </section>
      {managedPage && <ManagedPageContentView content={managedPage} showHeroImage={false} />}

      {isCategoryPage ? (
        <section className="mx-auto max-w-7xl px-4 py-10">
          {categoryServices.length > 0 ? (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
              {categoryServices.map((item) => (
                <article key={item.id} className="kk-service-card-detail flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  {getServiceVisualUrl(item) ? (
                    <img src={getServiceVisualUrl(item)} alt={`${item.name} — ${item.category}`} loading="lazy" className="kk-service-card-image h-48 w-full object-cover" />
                  ) : (
                    <div className="flex h-48 items-center justify-center bg-slate-100 text-sm text-slate-500">Project images can be shared during the enquiry.</div>
                  )}
                  <div className="flex flex-1 flex-col gap-4 p-6">
                    <div>
                      <h2 className="text-xl font-black text-slate-900">{item.name}</h2>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.description || getServicePageContent(item).description}</p>
                    </div>
                    {getServicePageContent(item).features.length > 0 && (
                      <ul className="space-y-2 border-t border-slate-100 pt-4">
                        {getServicePageContent(item).features.slice(0, 4).map((feature, index) => (
                          <li key={`${item.id}-feature-${index}`} className="flex items-start gap-2 text-xs text-slate-700">
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                            <span>{feature}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="mt-auto flex flex-col gap-3 border-t border-slate-100 pt-4">
                      {(item.indicativePriceMin !== undefined || item.indicativePriceMax !== undefined) && (
                        <p className="text-[11px] text-amber-700">
                          Indicative reference: {item.indicativePriceMin !== undefined ? formatINR(item.indicativePriceMin) : '—'}
                          {item.indicativePriceMax !== undefined ? ` – ${formatINR(item.indicativePriceMax)}` : '+'}
                          {item.pricingNote ? ` · ${item.pricingNote}` : ''}
                        </p>
                      )}
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Quotation</p>
                        <p className="mt-1 text-lg font-black text-slate-900">{servicePrice(item)}
                          {!item.priceOnRequest && Number.isFinite(item.basePrice) && item.basePrice > 0 && item.unit && (
                            <span className="ml-1 text-xs font-normal text-slate-500">/ {item.unit}</span>
                          )}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => openServiceDetails(item.id)} className="flex-1 rounded-xl border border-slate-300 px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50">View Details</button>
                        <button type="button" onClick={() => requestQuote(item)} className="flex-1 rounded-xl bg-blue-600 px-3 py-2.5 text-xs font-bold text-white hover:bg-blue-700">Request Quote</button>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div role="status" className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
              <ClipboardList className="mx-auto h-8 w-8 text-slate-400" />
              <h2 className="mt-4 text-xl font-bold text-slate-900">Services are being updated</h2>
              <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-slate-600">
                There are no published entries in this category yet. Send a general enquiry and the team can review your requirements.
              </p>
              <button type="button" onClick={() => requestQuote()} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white hover:bg-blue-700">
                Send a general enquiry <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </section>
      ) : (
        <section className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-10 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            {service ? (
              <>
                {getServiceVisualUrl(service) ? (
                  <img src={getServiceVisualUrl(service)} alt={`${service.name} — ${service.category}`} loading="lazy" className="h-64 w-full rounded-2xl border border-slate-200 object-cover sm:h-80" />
                ) : (
                  <div className="flex h-48 items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white text-sm text-slate-500">Project images can be shared during the enquiry.</div>
                )}
                {pageContent && pageContent.features.length > 0 && (
                  <div className="kk-service-detail-block rounded-2xl border border-slate-200 bg-white p-6">
                    <h2 className="text-lg font-bold text-slate-900">Service scope & key features</h2>
                    <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                      {pageContent.features.map((feature, index) => (
                        <li key={`${service.id}-feature-${index}`} className="flex items-start gap-2 text-sm text-slate-700">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                          <span>{feature}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {[
                  ['Benefits', pageContent?.benefits],
                  ["What's Included", pageContent?.included],
                  ["What's Not Included", pageContent?.excluded],
                  ['Service Process', pageContent?.process],
                  ['Frequently Asked Questions', pageContent?.faqs],
                ].filter(([, entries]) => Array.isArray(entries) && entries.length > 0).map(([heading, entries]) => (
                  <section key={heading as string} className="kk-service-detail-block rounded-2xl border border-slate-200 bg-white p-6">
                    <h2 className="text-lg font-bold text-slate-900">{heading as string}</h2>
                    <ul className="mt-3 space-y-2">
                      {(entries as string[]).map((entry, index) => (
                        <li key={`${service.id}-${String(heading)}-${index}`} className="flex items-start gap-2 text-sm leading-relaxed text-slate-700">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                          <span>{entry}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
                {service.estimatedDuration && (
                  <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
                    <strong>Estimated completion time:</strong> {service.estimatedDuration}
                  </p>
                )}
                {service.hsnSac && (
                  <p className="text-xs text-slate-500">HSN / SAC: <span className="font-mono">{service.hsnSac}</span></p>
                )}
              </>
            ) : (
              <div role="status" className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
                <ClipboardList className="mx-auto h-8 w-8 text-slate-400" />
                <h2 className="mt-4 text-xl font-bold text-slate-900">Service details are unavailable</h2>
                <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-slate-600">This service may have been unpublished or removed. Return to the services catalogue to browse current entries.</p>
                <button type="button" onClick={() => setActiveNav('services')} className="mt-5 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white hover:bg-blue-700">Browse Services</button>
              </div>
            )}
          </div>

          <aside className="kk-service-quote-panel h-fit rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-4">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Quotation</p>
            <div className="mt-2 text-2xl font-black text-slate-900">{service ? servicePrice(service) : 'Price on Request'}</div>
            {service && !service.priceOnRequest && Number.isFinite(service.basePrice) && service.basePrice > 0 && service.unit && (
              <p className="mt-1 text-xs text-slate-500">per {service.unit}</p>
            )}
            {(service?.indicativePriceMin !== undefined || service?.indicativePriceMax !== undefined) && (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Indicative market reference only</p>
                <p className="mt-1 text-base font-bold text-amber-950">
                  {service?.indicativePriceMin !== undefined ? formatINR(service.indicativePriceMin) : '—'}
                  {service?.indicativePriceMax !== undefined ? ` – ${formatINR(service.indicativePriceMax)}` : '+'}
                </p>
                {service?.pricingNote && <p className="mt-1 text-xs text-amber-800">{service.pricingNote}</p>}
                <p className="mt-1 text-[10px] text-amber-800">Not a final KlickKar price or confirmed quotation.</p>
              </div>
            )}
            {service?.estimatedDuration && <p className="mt-3 text-xs text-slate-600"><strong>Estimated duration:</strong> {service.estimatedDuration}</p>}
            <p className="mt-4 text-sm leading-relaxed text-slate-600">
              Final pricing depends on the confirmed specifications, quantity, site conditions and agreed scope. The written quotation will set out applicable terms.
            </p>
            <button type="button" onClick={() => requestQuote(service)} className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white hover:bg-blue-700">
              {service ? 'Request a Quote' : 'Send an Enquiry'} <ArrowRight className="h-4 w-4" />
            </button>
          </aside>
        </section>
      )}
    </div>
  );
};
