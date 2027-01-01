import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ManagedPageContentView } from '../src/components/public/ManagedPageContent.tsx';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('main website page editor is wired to public pages with safe content cards', () => {
  const admin = read('../src/components/admin/AdminDashboard.tsx');
  const defaults = read('../src/data/sitePageDefaults.ts');
  const publicContent = read('../src/components/public/ManagedPageContent.tsx');
  const home = read('../src/components/public/Hero.tsx');
  const componentFiles = [
    '../src/components/public/Hero.tsx',
    '../src/components/public/AboutSection.tsx',
    '../src/components/public/ServicesSection.tsx',
    '../src/components/public/HowItWorks.tsx',
    '../src/components/public/WhyChooseUs.tsx',
    '../src/components/public/TrustSection.tsx',
    '../src/components/public/ContactSection.tsx',
    '../src/components/public/ServiceDetailView.tsx',
    '../src/components/public/PropertyPage.tsx',
  ].map(read);

  assert.ok(admin.includes('Website Pages & Sections Editor'));
  assert.ok(admin.includes('SITE_PAGE_EDITOR_OPTIONS'));
  assert.ok(admin.includes('Save Main Website Pages'));
  assert.ok(admin.includes('+ Add content card'));
  assert.ok(admin.includes('Edit workflow steps'));
  assert.ok(admin.includes('Edit Why Choose Us cards'));
  assert.ok(admin.includes('Move content card'));
  assert.ok(admin.includes('Move up'));
  assert.ok(admin.includes('Move down'));
  assert.ok(admin.includes("!cmsLoaded && ['services', 'gallery', 'content_offers', 'info_pages'].includes(activeTab)"));
  assert.ok(admin.includes('cmsSaveStatus === \'saved\' && managedPageSaved'));
  assert.ok(admin.includes('Every page and content-card image must use a valid public HTTPS URL'));
  assert.ok(admin.includes('Retry save'));
  assert.ok(publicContent.includes('getCredentialFreeHttpsImageUrl'));
  assert.ok(publicContent.includes('ContentText'));
  assert.ok(publicContent.includes('block.imageAlt'));
  assert.ok(home.includes('absolute inset-0 h-full w-full object-cover opacity-20'));
  assert.ok(home.includes('src={ASSETS.mascotTools} alt="KlickKar brand mascot"'));
  for (const component of componentFiles) assert.ok(component.includes('ManagedPageContentView'));
  for (const key of ['home', 'about', 'services', 'prefabrication', 'fabrication', 'automation', 'security', 'maintenance', 'renovation', 'construction', 'property', 'how-it-works', 'why-choose-us', 'trust', 'contact']) {
    assert.ok(defaults.includes(`value: '${key}'`), `missing editable page option ${key}`);
  }
});

test('supporting public sections receive additive responsive visual treatments', () => {
  const about = read('../src/components/public/AboutSection.tsx');
  const process = read('../src/components/public/HowItWorks.tsx');
  const reasons = read('../src/components/public/WhyChooseUs.tsx');
  const trust = read('../src/components/public/TrustSection.tsx');
  const contact = read('../src/components/public/ContactSection.tsx');
  const gallery = read('../src/components/public/GallerySection.tsx');
  const styles = read('../src/index.css');

  assert.ok(about.includes('siteContent?.aboutHeadline'));
  assert.ok(about.includes('OFFICIAL_COMPANY_DETAILS.legalEntity'));
  assert.ok(about.includes('ASSETS.mascotBadge'));
  assert.ok(about.includes('kk-about-visual-card'));

  assert.ok(process.includes('Submit Requirement or Chat'));
  assert.ok(process.includes('Written Quotation'));
  assert.ok(process.includes('setIsBookingModalOpen(true)'));
  assert.ok(process.includes('kk-process-card'));
  assert.ok(process.includes('hasManagedSteps ? managedSteps.map'));
  assert.ok(process.includes('ManagedPageContentView content={managedPage} showCards={false}'));

  assert.ok(reasons.includes('OFFICIAL_COMPANY_DETAILS.cin'));
  assert.ok(reasons.includes('points.map'));
  assert.ok(reasons.includes('kk-proof-card'));
  assert.ok(reasons.includes('hasManagedProofPoints ? managedProofPoints.map'));
  assert.ok(reasons.includes('ManagedPageContentView content={managedPage} showCards={false}'));

  assert.ok(trust.includes('item.quote.trim()'));
  assert.ok(trust.includes('safeHttpUrl(client.websiteUrl)'));
  assert.ok(trust.includes('kk-testimonial-card'));

  assert.ok(contact.includes('onSubmit={handleSubmit}'));
  assert.ok(contact.includes('addTelegramLead('));
  assert.ok(contact.includes('normalizeIndianMobile(phone)'));
  assert.ok(contact.includes('kk-contact-form'));

  assert.ok(gallery.includes('item.description'));
  assert.ok(gallery.includes('safeImageUrl(item.imageUrl)'));
  assert.ok(gallery.includes('kk-gallery-card'));
  assert.ok(gallery.includes('decoding="async"'));
  assert.ok(gallery.includes('onError={() => setFailed(true)}'));
  assert.ok(gallery.includes('Project image currently unavailable'));
  assert.ok(gallery.includes('aria-label={\`${title} image unavailable\`}'));

  assert.ok(styles.includes('@media (hover: hover) and (pointer: fine)'));
  assert.ok(styles.includes('@media (max-width: 640px)'));
  assert.ok(styles.includes('@media (prefers-reduced-motion: reduce)'));
});


test('property and service detail pages keep their routing and enquiry flows with responsive styling', () => {
  const property = read('../src/components/public/PropertyPage.tsx');
  const service = read('../src/components/public/ServiceDetailView.tsx');
  const styles = read('../src/index.css');

  assert.ok(property.includes('property.isPublished && matchesCategory'));
  assert.ok(property.includes('selectPropertyCategory'));
  assert.ok(property.includes("window.addEventListener('hashchange'"));
  assert.ok(property.includes('submitEnquiry'));
  assert.ok(property.includes('role="dialog"'));
  assert.ok(property.includes('kk-property-card'));
  assert.ok(property.includes('kk-property-hero'));

  assert.ok(service.includes('service.published !== false'));
  assert.ok(service.includes('openBookingForService(item.id)'));
  assert.ok(service.includes('service?.description'));
  assert.ok(service.includes('Indicative market reference only'));
  assert.ok(service.includes('kk-service-card-detail'));
  assert.ok(service.includes('kk-service-quote-panel'));

  assert.ok(styles.includes('.kk-public-hero::after'));
  assert.ok(styles.includes('.kk-property-card:hover'));
  assert.ok(styles.includes('.kk-service-card-detail:hover'));
  assert.ok(styles.includes('@media (prefers-reduced-motion: reduce)'));
});


test('admin information page editor renders a live preview of editable page copy', () => {
  const admin = read('../src/components/admin/AdminDashboard.tsx');
  assert.ok(admin.includes('const InfoPageDraftPreview'));
  assert.ok(admin.includes('aria-label="Page content preview"'));
  assert.ok(admin.includes('Live draft preview'));
  assert.ok(admin.includes('draft.contentText.split'));
  assert.ok(admin.includes('Preview limited to first 8 content blocks.'));
});

test('admin information page editor previews only safe public HTTPS hero images', () => {
  const admin = read('../src/components/admin/AdminDashboard.tsx');
  assert.ok(admin.includes('const InfoPageHeroPreview'));
  assert.ok(admin.includes("parsed.protocol === 'https:'"));
  assert.ok(admin.includes('decoding="async"'));
  assert.ok(admin.includes('onError={() => setFailedUrl(safeUrl)}'));
  assert.ok(admin.includes('Live image preview'));
  assert.ok(admin.includes('Image preview could not load'));
});

test('public information pages are routed and discoverable from the footer', () => {
  const app = read('../src/App.tsx');
  const footer = read('../src/components/layout/Footer.tsx');
  const pages = read('../src/components/public/InfoPages.tsx');

  for (const page of ['faq', 'blog', 'terms', 'privacy', 'partner-agreement', 'disclaimers', 'subscription-plans']) {
    assert.ok(app.includes(`activeNav === '${page}'`), `missing App route for ${page}`);
    assert.ok(footer.includes(`page: '${page}'`), `missing footer link for ${page}`);
  }

  assert.ok(pages.includes('Frequently Asked Questions'));
  assert.ok(pages.includes('KlickKar Insights'));
  assert.ok(pages.includes('Terms & Conditions'));
  assert.ok(pages.includes('Privacy Policy'));
  assert.ok(pages.includes('Partner Agreement'));
  assert.ok(pages.includes('Disclaimers'));
  assert.ok(pages.includes('Subscription Plans'));
  assert.ok(pages.includes('does not start a subscription or create a charge'));
});


test('information pages expose editable defaults and administrator content controls', () => {
  const pages = read('../src/components/public/InfoPages.tsx');
  const admin = read('../src/components/admin/AdminDashboard.tsx');
  const types = read('../src/types/index.ts');
  const styles = read('../src/index.css');
  assert.ok(pages.includes('INFO_PAGE_EDITOR_DEFAULTS'));
  assert.ok(pages.includes('siteContent.infoPages?.[page]'));
  assert.ok(pages.includes('override.contentText'));
  assert.ok(admin.includes('Information Pages Manager'));
  assert.ok(admin.includes('FAQs, Blog & Policies CMS'));
  assert.ok(admin.includes('Save all page changes'));
  assert.ok(admin.includes('grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-4'));
  assert.ok(admin.includes('kk-admin-nav-tab min-w-0'));
  assert.ok(admin.includes('whitespace-normal'));
  assert.ok(!admin.includes('xl:grid-cols-6'));
  assert.ok(styles.includes('@media (min-width: 1280px) {\n  .kk-admin-nav-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }'));
  assert.ok(admin.includes('role="tablist" aria-label="Website pages to edit"'));
  for (const label of ['FAQs', 'Blog & Guides', 'Subscription Plans', 'Terms & Conditions', 'Privacy Policy', 'Partner Agreement', 'Disclaimers']) {
    assert.ok(admin.includes(`['${label === 'FAQs' ? 'faq' : label === 'Blog & Guides' ? 'blog' : label === 'Subscription Plans' ? 'subscription-plans' : label === 'Terms & Conditions' ? 'terms' : label === 'Privacy Policy' ? 'privacy' : label === 'Partner Agreement' ? 'partner-agreement' : 'disclaimers'}', '${label}']`), `missing editable page tab for ${label}`);
  }
  assert.ok(admin.includes('grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-4'));
  assert.ok(!admin.includes('overflow-x-auto no-scrollbar border-b border-slate-200 pb-2'));
  assert.ok(types.includes('infoPages?: Partial<Record<InfoPageKey, InfoPageEditorContent>>'));
});


test('administrator navigation and information-page editor stay directly accessible', () => {
  const admin = read('../src/components/admin/AdminDashboard.tsx');
  const styles = read('../src/index.css');

  assert.ok(admin.includes('kk-admin-nav-grid'));
  assert.ok(admin.includes('role="tablist" aria-label="Administrator sections"'));
  assert.ok(admin.includes("['faq', 'FAQs']") || admin.includes("['faq', 'FAQs'],"));
  for (const page of ['FAQs', 'Blog & Guides', 'Subscription Plans', 'Terms & Conditions', 'Privacy Policy', 'Partner Agreement', 'Disclaimers']) {
    assert.ok(admin.includes(page), `missing direct editor navigation for ${page}`);
  }
  assert.ok(admin.includes('aria-label="Website pages to edit"'));
  assert.ok(styles.includes('.kk-admin-nav-grid > .kk-admin-nav-tab'));
  assert.ok(styles.includes('grid-template-columns: repeat(4, minmax(0, 1fr))'));
  assert.ok(styles.includes('overflow-wrap: anywhere'));
});

test('admin CMS exposes individual FAQ and blog article management', () => {
  const admin = read('../src/components/admin/AdminDashboard.tsx');
  const publicPages = read('../src/components/public/InfoPages.tsx');
  const types = read('../src/types/index.ts');
  assert.ok(admin.includes('FAQ entries'));
  assert.ok(admin.includes('+ Add FAQ'));
  assert.ok(admin.includes('FAQ question'));
  assert.ok(admin.includes('Blog & Guides articles'));
  assert.ok(admin.includes('+ Add article'));
  assert.ok(admin.includes('image URL'));
  assert.ok(admin.includes('full article text separately'));
  assert.ok(types.includes('export interface InfoPageFaqItem'));
  assert.ok(types.includes('export interface InfoPageBlogPost'));
  assert.ok(publicPages.includes('override.faqItems'));
  assert.ok(publicPages.includes('override.blogPosts'));
  assert.ok(publicPages.includes('Article image unavailable'));
});

test('CMS editor drafts resynchronize only when their own saved content slice changes', () => {
  const admin = read('../src/components/admin/AdminDashboard.tsx');
  assert.ok(admin.includes('}, [siteContent.infoPages]);'));
  assert.ok(admin.includes('siteContent.managedPages,\n    siteContent.heroTagline,'));
  assert.ok(admin.includes('}, [siteContent.testimonials]);'));
  assert.ok(admin.includes('}, [siteContent.clients]);'));
  assert.ok(admin.includes('}, [siteContent.galleryItems]);'));
  assert.ok(admin.includes('saving one CMS section must not discard'));
});


test('managed page content preserves paragraph and bullet-list order', () => {
  const markup = renderToStaticMarkup(createElement(ManagedPageContentView, {
    content: {
      eyebrow: '',
      title: 'Service scope',
      introduction: '',
      heroImageUrl: '',
      contentText: [
        '## Scope',
        'Intro paragraph',
        '- First bullet',
        '- Second bullet',
        'Middle paragraph',
        '- Third bullet',
        'Final paragraph',
      ].join('\\n'),
      blocks: [],
    },
  }));

  const positions = [
    markup.indexOf('Intro paragraph'),
    markup.indexOf('First bullet'),
    markup.indexOf('Second bullet'),
    markup.indexOf('Middle paragraph'),
    markup.indexOf('Third bullet'),
    markup.indexOf('Final paragraph'),
  ];
  assert.ok(positions.every((position) => position >= 0), 'all authored content must render');
  assert.ok(positions.every((position, index) => index === 0 || positions[index - 1] < position),
    'paragraphs and lists must remain in their authored order');
  assert.equal((markup.match(/<ul/g) || []).length, 2,
    'consecutive bullets should share a list and a later list should stay after the intervening paragraph');
});
