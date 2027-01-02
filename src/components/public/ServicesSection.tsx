import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { formatINR } from '../../utils/gstHelper';
import { getServiceVisualUrl } from '../../utils/serviceVisuals';
import { ManagedPageContentView } from './ManagedPageContent';
import {
  CheckCircle2,
  ArrowRight,
  ShieldCheck,
  Layers,
  Wrench,
  Cpu,
  Camera,
  Hammer,
  Clock,
  Building,
  Paintbrush,
  Snowflake,
} from 'lucide-react';

export const ServicesSection: React.FC = () => {
  const { services, cmsLoaded, cmsSaveStatus, cmsSaveError, retryCmsSave, openBookingForService, setIsBookingModalOpen, setActiveNav, siteContent } = useApp();
  const managedPage = siteContent.managedPages?.services;
  const publishedServices = services.filter((service) => service.published !== false);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  React.useEffect(() => {
    const syncCategoryFromHash = () => {
      const match = window.location.hash.match(/^#services-category\/(.+)$/);
      if (!match) {
        setSelectedCategory('All');
        return;
      }
      try {
        setSelectedCategory(decodeURIComponent(match[1]));
      } catch {
        setSelectedCategory('All');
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

  const selectCategory = (category: string) => {
    setSelectedCategory(category);
    const nextHash = category === 'All' ? '' : `#services-category/${encodeURIComponent(category)}`;
    window.history.pushState(null, '', window.location.pathname + window.location.search + nextHash);
  };

  const categories = ['All', ...Array.from(new Set(publishedServices.map((s) => s.category)))];

  const filteredServices =
    selectedCategory === 'All'
      ? publishedServices
      : publishedServices.filter((s) => s.category.trim().toLowerCase() === selectedCategory.trim().toLowerCase());

  const openServiceDetails = (serviceId: string) => {
    window.history.pushState(null, '', `#service/${encodeURIComponent(serviceId)}`);
    setActiveNav(`service:${serviceId}`);
  };

  const getIconForCategory = (cat: string) => {
    switch (cat.toLowerCase()) {
      case 'prefabrication':
        return <Layers className="w-5 h-5 text-blue-500" />;
      case 'fabrication':
        return <Hammer className="w-5 h-5 text-blue-600" />;
      case 'automation':
        return <Cpu className="w-5 h-5 text-sky-600" />;
      case 'security':
        return <Camera className="w-5 h-5 text-blue-700" />;
      case 'ac services':
        return <Snowflake className="w-5 h-5 text-sky-600" />;
      case 'renovation':
        return <Paintbrush className="w-5 h-5 text-blue-600" />;
      case 'maintenance':
        return <Wrench className="w-5 h-5 text-sky-700" />;
      case 'klickkar property':
        return <Building className="w-5 h-5 text-sky-500" />;
      default:
        return <Paintbrush className="w-5 h-5 text-blue-500" />;
    }
  };

  return (
    <>
    <section id="services-section" className="kk-services-section py-20 bg-slate-50 border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-12 space-y-3">
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-widest text-blue-700 bg-blue-100/70 px-3 py-1 rounded-full">
            <span>{managedPage?.eyebrow?.trim() || 'Explore KlickKar Services'}</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-black text-slate-900 tracking-tight">
            {managedPage?.title?.trim() || 'Services for Projects, Homes & Businesses'}
          </h2>
          <p className="text-sm sm:text-base text-slate-600">
            {managedPage?.introduction?.trim() || 'Browse the currently published service categories. Share your requirements to receive details and a quotation based on the confirmed scope.'}
          </p>
        </div>

        {/* Filter Categories */}
        <div className="flex flex-wrap items-center justify-center gap-2 mb-12">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              aria-pressed={selectedCategory === cat}
              onClick={() => selectCategory(cat)}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-blue-600 text-white shadow-md'
                  : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Services Grid */}
        {filteredServices.length === 0 ? (
          <div role={!cmsLoaded && cmsSaveStatus === 'error' ? 'alert' : 'status'} className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <h3 className="text-lg font-bold text-slate-900">
              {!cmsLoaded
                ? cmsSaveStatus === 'error' ? 'Services could not be loaded' : 'Loading services...'
                : publishedServices.length === 0 ? 'No services published yet' : 'No services in this category'}
            </h3>
            <p className="mx-auto mt-2 max-w-xl text-sm text-slate-600">
              {!cmsLoaded
                ? cmsSaveStatus === 'error'
                  ? cmsSaveError || 'Please retry loading the approved service catalogue.'
                  : 'Loading the latest approved service catalogue.'
                : publishedServices.length === 0
                  ? 'The service catalogue will appear here once approved entries are published. You can still share a general project enquiry.'
                  : 'Try another category or view all currently published services.'}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              {!cmsLoaded && cmsSaveStatus === 'error' && (
                <button type="button" onClick={retryCmsSave} className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50">Retry loading services</button>
              )}
              {publishedServices.length > 0 && (
                <button type="button" onClick={() => selectCategory('All')} className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50">View all services</button>
              )}
              <button type="button" onClick={() => setIsBookingModalOpen(true)} className="rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-700">Send a general enquiry</button>
            </div>
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {filteredServices.map((service) => (
            <div
              key={service.id}
              className="kk-service-card bg-white rounded-2xl border border-slate-200/90 shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col overflow-hidden group"
            >
              {/* Image banner */}
              <div className="relative h-48 overflow-hidden bg-slate-900">
                {(service.imageUrl || getServiceVisualUrl(service)) ? <img src={service.imageUrl || getServiceVisualUrl(service)} alt={`${service.name} — ${service.category}`} loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 opacity-90" /> : <div className="flex h-full items-center justify-center text-sm font-semibold text-slate-400">Project image will be added after category review</div>}
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent"></div>
                <div className="absolute top-3 left-3 bg-white/90 backdrop-blur-xs text-slate-900 text-xs font-bold px-2.5 py-1 rounded-md flex items-center gap-1.5 shadow-xs">
                  {getIconForCategory(service.category)}
                  <span>{service.category}</span>
                </div>
                <div className="absolute bottom-3 left-3 text-white">
                  {service.hsnSac && <span className="text-[10px] text-slate-300 block font-mono">HSN / SAC: {service.hsnSac}</span>}
                  <div className="font-extrabold text-lg text-white leading-tight">
                    {service.name}
                  </div>
                </div>
              </div>

              {/* Card Body */}
              <div className="p-6 flex-1 flex flex-col justify-between space-y-4">
                <p className="text-xs text-slate-600 leading-relaxed">
                  {service.description}
                </p>

                {/* Features list */}
                <div className="space-y-1.5 pt-2 border-t border-slate-100">
                  {service.features.map((feat, idx) => (
                    <div key={idx} className="flex items-center gap-2 text-xs text-slate-700">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="truncate">{feat}</span>
                    </div>
                  ))}
                </div>

                {/* Pricing & CTA */}
                <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="text-[10px] text-slate-500 block uppercase font-bold tracking-wider">
                      {service.priceOnRequest ? 'Pricing' : 'Starting At'}
                    </span>
                    <div className="font-extrabold text-base text-slate-900 font-mono">
                      {service.priceOnRequest || !Number.isFinite(service.basePrice) || service.basePrice <= 0 ? 'Price on Request' : <>{formatINR(service.basePrice)}{' '}
                      {service.unit && <span className="text-[11px] font-normal text-slate-500">{service.unit}</span>}</>}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => openServiceDetails(service.id)} className="rounded-xl border border-slate-300 px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50">View Details</button>
                    <button
                      onClick={() => openBookingForService(service.id)}
                      className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-xs hover:shadow transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>Request Quote</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
        )}
      </div>
    </section>
    <ManagedPageContentView content={managedPage} />
    </>
  );
};
