import React from 'react';
import { useApp } from '../../context/AppContext';
import { ServiceItem } from '../../types';
import { formatINR } from '../../utils/gstHelper';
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

function getPublishedService(services: ServiceItem[], categoryKey: string): ServiceItem | undefined {
  const category = CATEGORY_LABELS[categoryKey] || categoryKey;
  return services.find((service) => service.category.trim().toLowerCase() === category.trim().toLowerCase());
}

export const ServiceDetailView: React.FC<ServiceDetailProps> = ({ categoryKey, serviceId }) => {
  const { services, openBookingForService, setIsBookingModalOpen, setActiveNav } = useApp();
  const category = CATEGORY_LABELS[categoryKey] || categoryKey;
  const publishedServices = services.filter((item) => item.published !== false);
  const service = serviceId
    ? publishedServices.find((item) => item.id === serviceId)
    : getPublishedService(publishedServices, categoryKey);
  const pageTitle = service?.name || (categoryKey === 'services' ? 'Services' : category);

  React.useEffect(() => {
    const previousTitle = document.title;
    const descriptionMeta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const previousDescription = descriptionMeta?.content ?? null;
    document.title = `${pageTitle} | KlickKar`;
    if (descriptionMeta) {
      descriptionMeta.content = service?.description || `Share your ${pageTitle.toLowerCase()} requirement with KlickKar for review.`;
    }
    return () => {
      document.title = previousTitle;
      if (descriptionMeta && previousDescription !== null) descriptionMeta.content = previousDescription;
    };
  }, [pageTitle, service?.description]);

  const requestQuote = () => {
    if (service) openBookingForService(service.id);
    else setIsBookingModalOpen(true);
  };

  return (
    <main className="min-h-screen bg-slate-50">
      <section className="bg-slate-950 px-4 py-14 text-white sm:py-20">
        <div className="mx-auto max-w-7xl">
          <button type="button" onClick={() => {
            window.history.replaceState(null, '', window.location.pathname + window.location.search);
            setActiveNav('services');
          }} className="mb-3 text-xs font-bold text-sky-300 hover:text-white">← Back to Services</button>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-300">KlickKar Services</p>
          <h1 className="mt-3 text-3xl font-black sm:text-5xl">{pageTitle}</h1>
          <p className="mt-4 max-w-3xl text-sm leading-relaxed text-slate-300 sm:text-base">
            {service?.description || `Explore ${category} enquiries with KlickKar. Share your requirements to receive details and a quotation based on the confirmed project scope.`}
          </p>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-10 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {service ? (
            <>
              {service.imageUrl ? (
                <img src={service.imageUrl} alt={service.name} className="h-64 w-full rounded-2xl border border-slate-200 object-cover sm:h-80" />
              ) : (
                <div className="flex h-48 items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white text-sm text-slate-500">Project images can be shared during the enquiry.</div>
              )}
              {service.features.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-6">
                  <h2 className="text-lg font-bold text-slate-900">Published service details</h2>
                  <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                    {service.features.map((feature, index) => (
                      <li key={`${service.id}-feature-${index}`} className="flex items-start gap-2 text-sm text-slate-700">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {service.hsnSac && (
                <p className="text-xs text-slate-500">HSN / SAC: <span className="font-mono">{service.hsnSac}</span></p>
              )}
            </>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
              <ClipboardList className="mx-auto h-8 w-8 text-slate-400" />
              <h2 className="mt-4 text-xl font-bold text-slate-900">Service details are being updated</h2>
              <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-slate-600">
                This category does not have a published service entry yet. Send a general enquiry and the team can review your requirements.
              </p>
              <button type="button" onClick={requestQuote} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white hover:bg-blue-700">
                Send a general enquiry <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-4">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Quotation</p>
          <div className="mt-2 text-2xl font-black text-slate-900">
            {service && !service.priceOnRequest && Number.isFinite(service.basePrice) && service.basePrice > 0
              ? formatINR(service.basePrice)
              : 'Price on Request'}
          </div>
          {service && !service.priceOnRequest && Number.isFinite(service.basePrice) && service.basePrice > 0 && service.unit && (
            <p className="mt-1 text-xs text-slate-500">per {service.unit}</p>
          )}
          <p className="mt-4 text-sm leading-relaxed text-slate-600">
            Final pricing depends on the confirmed specifications, quantity, site conditions and agreed scope. The written quotation will set out applicable terms.
          </p>
          <button type="button" onClick={requestQuote} className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white hover:bg-blue-700">
            {service ? 'Request a Quote' : 'Send an Enquiry'} <ArrowRight className="h-4 w-4" />
          </button>
        </aside>
      </section>
    </main>
  );
};
