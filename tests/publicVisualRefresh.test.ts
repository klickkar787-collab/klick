import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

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

  assert.ok(reasons.includes('OFFICIAL_COMPANY_DETAILS.cin'));
  assert.ok(reasons.includes('points.map'));
  assert.ok(reasons.includes('kk-proof-card'));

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

  assert.ok(styles.includes('@media (hover: hover) and (pointer: fine)'));
  assert.ok(styles.includes('@media (max-width: 640px)'));
  assert.ok(styles.includes('@media (prefers-reduced-motion: reduce)'));
});
