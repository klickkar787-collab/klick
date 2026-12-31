import React from 'react';
import { useApp } from '../../context/AppContext';
import type { SiteGalleryCategory } from '../../types';

const CATEGORIES: SiteGalleryCategory[] = [
  'Prefabrication',
  'Fabrication',
  'Automation',
  'Security',
  'Services',
];

function safeImageUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

const GalleryImage: React.FC<{ imageUrl: string; title: string; altText: string }> = ({ imageUrl, title, altText }) => {
  const [failed, setFailed] = React.useState(false);

  if (failed) {
    return (
      <div
        role="img"
        aria-label={`${title} image unavailable`}
        className="flex h-56 w-full items-center justify-center bg-slate-100 px-4 text-center text-xs font-medium text-slate-500"
      >
        Project image currently unavailable
      </div>
    );
  }

  return (
    <img
      src={imageUrl}
      alt={altText.trim() || title}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className="kk-gallery-image h-56 w-full bg-slate-100 object-cover"
    />
  );
};

export const GallerySection: React.FC = () => {
  const { siteContent } = useApp();
  const items = (siteContent.galleryItems ?? []).filter((item) => item.active !== false && item.title.trim() && safeImageUrl(item.imageUrl));

  if (items.length === 0) return null;

  return (
    <section id="project-gallery" className="kk-content-section kk-gallery-section border-b border-slate-200 bg-white py-16 sm:py-20">
      <div className="mx-auto max-w-7xl space-y-10 px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl space-y-3 text-center">
          <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-blue-700">Project Portfolio</p>
          <h2 className="text-3xl font-black tracking-tight text-slate-900 sm:text-4xl">Our Work Gallery</h2>
          <p className="text-sm text-slate-600">Selected project photographs across our engineering and service categories.</p>
        </div>
        {CATEGORIES.map((category) => {
          const categoryItems = items.filter((item) => item.category === category);
          if (categoryItems.length === 0) return null;
          return (
            <div key={category} className="space-y-4">
              <h3 className="border-l-4 border-blue-600 pl-3 text-lg font-bold text-slate-900">{category}</h3>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {categoryItems.map((item) => {
                  const imageUrl = safeImageUrl(item.imageUrl);
                  if (!imageUrl) return null;
                  return (
                    <figure key={item.id} className="kk-gallery-card overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                      <GalleryImage key={`${item.id}:${imageUrl}`} imageUrl={imageUrl} title={item.title} altText={item.imageAlt ?? ''} />
                      <figcaption className="space-y-1 p-4">
                        <h4 className="font-bold text-slate-900">{item.title}</h4>
                        {item.description && <p className="text-xs leading-relaxed text-slate-600">{item.description}</p>}
                      </figcaption>
                    </figure>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
