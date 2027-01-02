import React from 'react';
import { useApp } from '../../context/AppContext';
import { ManagedPageContentView } from './ManagedPageContent';

function safeHttpUrl(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

export const TrustSection: React.FC = () => {
  const { siteContent } = useApp();
  const managedPage = siteContent.managedPages?.trust;
  const testimonials = (siteContent.testimonials ?? []).filter((item) => item.active !== false && item.quote.trim() && item.author.trim());
  const clients = (siteContent.clients ?? []).filter((item) => item.active !== false && item.name.trim());

  if (!testimonials.length && !clients.length) return null;

  return (
    <>
    <section className="kk-content-section kk-trust-section border-y border-slate-200 bg-slate-50 py-16 sm:py-20">
      <div className="mx-auto max-w-7xl space-y-14 px-4 sm:px-6 lg:px-8">
        {clients.length > 0 && (
          <div>
            <div className="mb-7 text-center">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-700">{managedPage?.eyebrow?.trim() || 'Our Network'}</p>
              <h2 className="mt-2 text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">{managedPage?.title?.trim() || 'Clients & Partners'}</h2>
              {managedPage?.introduction?.trim() && <p className="mt-2 text-sm text-slate-600">{managedPage.introduction}</p>}
            </div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {clients.map((client) => {
                const logoUrl = safeHttpUrl(client.logoUrl);
                const websiteUrl = safeHttpUrl(client.websiteUrl);
                const card = (
                  <div className="kk-client-card flex min-h-24 items-center justify-center rounded-xl border border-slate-200 bg-white p-4 text-center shadow-sm">
                    {logoUrl ? (
                      <img src={logoUrl} alt={client.name} loading="lazy" className="max-h-14 max-w-full object-contain" />
                    ) : (
                      <span className="text-sm font-bold text-slate-700">{client.name}</span>
                    )}
                  </div>
                );
                return websiteUrl ? (
                  <a key={client.id} href={websiteUrl} target="_blank" rel="noopener noreferrer" aria-label={client.name}>{card}</a>
                ) : <div key={client.id}>{card}</div>;
              })}
            </div>
          </div>
        )}

        {testimonials.length > 0 && (
          <div>
            <div className="mb-7 text-center">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-700">Customer Feedback</p>
              <h2 className="mt-2 text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">What Our Customers Say</h2>
            </div>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {testimonials.map((item) => (
                <figure key={item.id} className="kk-testimonial-card flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  {typeof item.rating === 'number' && item.rating >= 1 && item.rating <= 5 && (
                    <div className="mb-3 flex gap-1 text-amber-500" aria-label={`${item.rating} out of 5 stars`}>
                      {Array.from({ length: Math.round(item.rating) }, (_, index) => <span key={index} aria-hidden="true">★</span>)}
                    </div>
                  )}
                  <blockquote className="flex-1 text-sm leading-relaxed text-slate-700">“{item.quote}”</blockquote>
                  <figcaption className="mt-5 border-t border-slate-100 pt-4">
                    <div className="font-bold text-slate-900">{item.author}</div>
                    {(item.role || item.company) && <div className="mt-1 text-xs text-slate-500">{[item.role, item.company].filter(Boolean).join(' · ')}</div>}
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
    <ManagedPageContentView content={managedPage} />
    </>
  );
};
