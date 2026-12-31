import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import type { Pool } from 'pg';

import { createCmsRouter, isBundle } from '../src/server/cmsRoutes.ts';
import { SESSION_COOKIE_NAME } from '../src/server/authRoutes.ts';

function createPool() {
  let connectCalls = 0;
  const pool = {
    query: async () => ({
      rows: [{
        id: '123e4567-e89b-42d3-a456-426614174001',
        email: 'admin@example.test',
        full_name: 'Test Admin',
        phone: null,
        company_name: null,
        role: 'admin',
        status: 'active',
        password_hash: 'not-used',
        created_at: new Date('2026-12-18T00:00:00.000Z'),
        last_login_at: null,
      }],
    }),
    connect: async () => {
      connectCalls += 1;
      return {
        query: async () => ({ rows: [], rowCount: 1 }),
        release: () => undefined,
      };
    },
  } as unknown as Pool;
  return { pool, getConnectCalls: () => connectCalls };
}

test('CMS admin write rejects missing and non-canonical Origin values before database writes', async () => {
  const poolState = createPool();
  const app = express();
  app.use(express.json());
  app.use('/api/cms', createCmsRouter(poolState.pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start CMS test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const invalidOrigins = [undefined, `https://127.0.0.1:${address.port}`, `${baseUrl}/unexpected-path`, `${baseUrl}?unexpected=query`, `http://user:password@127.0.0.1:${address.port}`];
  try {
    for (const origin of invalidOrigins) {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      };
      if (origin !== undefined) headers.Origin = origin;
      const response = await fetch(`${baseUrl}/api/cms`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ bundle: { services: [], offers: [], siteContent: {} } }),
      });
      assert.equal(response.status, 403);
      assert.equal(response.headers.get('cache-control'), 'no-store');
    }
    assert.equal(poolState.getConnectCalls(), 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


const validCmsBundle = {
  services: [{
    id: 'service-1',
    name: 'Fabrication',
    category: 'Fabrication',
    hsnSac: '7308',
    description: 'Custom fabrication work',
    basePrice: 450,
    unit: 'per sq. ft',
    imageUrl: 'https://example.test/service.jpg',
    features: ['Custom design'],
    estimatedDuration: 'Site assessment and schedule confirmation',
    benefits: ['Clear scope before work begins'],
    included: ['Site measurements'],
    excluded: ['Unapproved structural changes'],
    process: ['Requirement review', 'Site inspection', 'Quotation'],
    faqs: ['Can I request a custom size? Yes, after assessment.'],
    indicativePriceMin: 450,
    indicativePriceMax: 900,
    pricingNote: 'Indicative reference only; final quote after inspection.',
    popular: true,
    itemType: 'service',
  }],
  offers: [{
    id: 'offer-1',
    code: 'WELCOME',
    title: 'Welcome offer',
    discountPercentage: 10,
    maxDiscount: 1000,
    description: 'Introductory offer',
    validUntil: '2027-12-31',
    active: true,
  }],
  siteContent: {
    heroTagline: 'No Fikar',
    heroHeadline: 'Engineering services',
    heroSubheadline: 'Fabrication and property solutions',
    announcementBar: '',
    aboutHeadline: 'About KlickKar',
    aboutDescription: 'Company information',
    footerNotice: 'Terms apply',
    testimonials: [{ id: 't-1', quote: 'Great service', author: 'Customer', rating: 5 }],
    clients: [{ id: 'c-1', name: 'Client', logoUrl: 'https://example.test/logo.png', websiteUrl: 'https://example.test/' }],
    galleryItems: [{ id: 'g-1', title: 'Prefab site office', category: 'Prefabrication', imageUrl: 'https://example.test/gallery.jpg', description: 'Approved project photo', active: true }],
  },
};

test('CMS admin write rolls back and releases its client when audit logging fails', async () => {
  const statements: string[] = [];
  let releaseCalls = 0;
  const pool = {
    query: async () => ({
      rows: [{
        id: '123e4567-e89b-42d3-a456-426614174001',
        email: 'admin@example.test',
        full_name: 'Test Admin',
        phone: null,
        company_name: null,
        role: 'admin',
        status: 'active',
        password_hash: 'not-used',
        created_at: new Date('2026-12-18T00:00:00.000Z'),
        last_login_at: null,
      }],
    }),
    connect: async () => ({
      query: async (sql: string) => {
        statements.push(sql.replace(/\s+/g, ' ').trim().match(/^INSERT INTO ([\w]+)/)?.[1] ?? sql.trim());
        if (sql.includes('INSERT INTO audit_log')) throw new Error('simulated audit write failure');
        return { rows: [], rowCount: 1 };
      },
      release: () => { releaseCalls += 1; },
    }),
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/cms', createCmsRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start CMS test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const response = await fetch(`${baseUrl}/api/cms`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify({ bundle: validCmsBundle }),
    });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(statements, ['BEGIN', 'site_content', 'audit_log', 'ROLLBACK']);
    assert.equal(releaseCalls, 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('CMS admin write response is not cacheable', async () => {
  const poolState = createPool();
  const app = express();
  app.use(express.json());
  app.use('/api/cms', createCmsRouter(poolState.pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start CMS test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const response = await fetch(`${baseUrl}/api/cms`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify({ bundle: validCmsBundle }),
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { success: true });
    assert.equal(poolState.getConnectCalls(), 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('CMS admin write rejects invalid bundles before opening a database transaction', async () => {
  const poolState = createPool();
  const app = express();
  app.use(express.json());
  app.use('/api/cms', createCmsRouter(poolState.pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start CMS test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const response = await fetch(`${baseUrl}/api/cms`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify({ bundle: { services: [], offers: [], siteContent: {}, privateField: 'must-not-persist' } }),
    });
    assert.equal(response.status, 400);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(poolState.getConnectCalls(), 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('CMS bundle validates managed website page content and safe image fields', () => {
  const page = {
    eyebrow: 'KlickKar Services',
    title: 'Prefabrication',
    introduction: 'Browse published prefabrication services.',
    heroImageUrl: 'https://example.test/prefab-hero.jpg',
    contentText: '## Planning a cabin\\nShare the intended use and site details.',
    blocks: [{
      id: 'prefab-card-1',
      title: 'Portable Office',
      body: 'Modular office options.',
      imageUrl: 'https://example.test/portable-office.jpg',
      imageAlt: 'Portable modular office',
      active: true,
    }],
  };
  const valid = structuredClone(validCmsBundle);
  Object.assign(valid.siteContent, { managedPages: { prefabrication: page, home: { ...page, heroImageUrl: '', blocks: [] } } });
  assert.equal(isBundle(valid), true);

  const unsafeImage = structuredClone(valid);
  Object.assign(unsafeImage.siteContent, { managedPages: { prefabrication: { ...page, heroImageUrl: 'http://example.test/unsafe.jpg' } } });
  assert.equal(isBundle(unsafeImage), false);

  const duplicateBlock = structuredClone(valid);
  Object.assign(duplicateBlock.siteContent, { managedPages: { prefabrication: { ...page, blocks: [...page.blocks, { ...page.blocks[0], title: 'Duplicate ID' }] } } });
  assert.equal(isBundle(duplicateBlock), false);

  const unknownPage = structuredClone(valid);
  Object.assign(unknownPage.siteContent, { managedPages: { unknown: page } });
  assert.equal(isBundle(unknownPage), false);

  const oversizedBlock = structuredClone(valid);
  Object.assign(oversizedBlock.siteContent, { managedPages: { prefabrication: { ...page, blocks: [{ ...page.blocks[0], body: 'x'.repeat(4001) }] } } });
  assert.equal(isBundle(oversizedBlock), false);
});

test('CMS bundle accepts valid existing service, offer and site content shapes', () => {
  assert.equal(isBundle(validCmsBundle), true);
});

test('CMS bundle accepts editable information pages and rejects unsafe or oversized page content', () => {
  const valid = structuredClone(validCmsBundle) as typeof validCmsBundle & { siteContent: typeof validCmsBundle.siteContent & { propertyPageHeadline?: string; propertyPageIntroduction?: string; propertyCategories?: Array<{ value: string; title: string; description: string; imageUrl: string; imageAlt: string; [key: string]: unknown }>; infoPages: Record<string, { eyebrow: string; title: string; introduction: string; heroImageUrl: string; contentText: string; faqItems?: Array<{ question: string; answer: string }>; blogPosts?: Array<{ category: string; readTime: string; title: string; summary: string; imageUrl: string; content: string }>; subscriptionPlans?: Array<{ id: string; name: string; audience: string; description: string; examples: string[]; active?: boolean; [key: string]: unknown }>; [key: string]: unknown }> } };
  valid.siteContent.infoPages = {
    faq: { eyebrow: 'Help Centre', title: 'FAQs', introduction: 'Answers', heroImageUrl: 'https://example.test/faq.jpg', contentText: '## Question\nAnswer' },
    blog: { eyebrow: 'Insights', title: 'Guides', introduction: 'Guides', heroImageUrl: '', contentText: '## Article\nSummary' },
    'subscription-plans': {
      eyebrow: 'Service Programmes',
      title: 'Subscription Plans',
      introduction: 'Planning formats only.',
      heroImageUrl: '',
      contentText: '## Proposal checklist',
      subscriptionPlans: [{
        id: 'home-care',
        name: 'Home Care',
        audience: 'Residential homes and apartments',
        description: 'A draft programme for recurring maintenance requests.',
        examples: ['AC and appliance service coordination', 'Plumbing and electrical requests'],
        active: true,
      }],
    },
  };
  valid.siteContent.propertyPageHeadline = 'Properties for Sale';
  valid.siteContent.propertyPageIntroduction = 'Explore property categories.';
  valid.siteContent.propertyCategories = [
    { value: 'Residential Property', title: 'Residential', description: 'Homes and apartments.', imageUrl: 'https://example.test/residential.jpg', imageAlt: 'Residential home' },
    { value: 'Commercial Property', title: 'Commercial', description: 'Office and retail spaces.', imageUrl: 'https://example.test/commercial.jpg', imageAlt: 'Commercial space' },
    { value: 'Industrial Property', title: 'Industrial', description: 'Warehouses and industrial plots.', imageUrl: 'https://example.test/industrial.jpg', imageAlt: 'Industrial warehouse' },
    { value: 'Farm House', title: 'Farm House', description: 'Farmhouse properties.', imageUrl: 'https://example.test/farm.jpg', imageAlt: 'Farmhouse property' },
    { value: 'Agricultural Property', title: 'Agricultural', description: 'Agricultural land enquiries.', imageUrl: 'https://example.test/agricultural.jpg', imageAlt: 'Agricultural land' },
  ];
  valid.siteContent.infoPages.faq!.faqItems = [{ question: 'How do I enquire?', answer: 'Use the enquiry form.' }];
  valid.siteContent.infoPages.blog!.blogPosts = [{ category: 'Planning', readTime: '3 min read', title: 'Planning a project', summary: 'A short guide.', imageUrl: 'https://example.test/article.jpg', content: 'First paragraph.\\n\\nSecond paragraph.' }];
  assert.equal(isBundle(valid), true);

  const unsafeImage = structuredClone(valid);
  unsafeImage.siteContent.infoPages.faq!.heroImageUrl = 'javascript:alert(1)';
  assert.equal(isBundle(unsafeImage), false);

  const extraField = structuredClone(valid);
  Object.assign(extraField.siteContent.infoPages.faq!, { privateToken: 'nope' });
  assert.equal(isBundle(extraField), false);

  const unknownPage = structuredClone(valid);
  unknownPage.siteContent.infoPages.unknown = { eyebrow: '', title: '', introduction: '', heroImageUrl: '', contentText: '' };
  assert.equal(isBundle(unknownPage), false);

  const invalidFaq = structuredClone(valid);
  invalidFaq.siteContent.infoPages.faq!.faqItems![0].question = 'q'.repeat(301);
  assert.equal(isBundle(invalidFaq), false);

  const unsafeArticleImage = structuredClone(valid);
  unsafeArticleImage.siteContent.infoPages.blog!.blogPosts![0].imageUrl = 'javascript:alert(1)';
  assert.equal(isBundle(unsafeArticleImage), false);

  const unknownArticleField = structuredClone(valid);
  Object.assign(unknownArticleField.siteContent.infoPages.blog!.blogPosts![0], { adminToken: 'nope' });
  assert.equal(isBundle(unknownArticleField), false);

  const invalidPlan = structuredClone(valid);
  invalidPlan.siteContent.infoPages['subscription-plans']!.subscriptionPlans![0].name = 'n'.repeat(121);
  assert.equal(isBundle(invalidPlan), false);

  const duplicatePlanId = structuredClone(valid);
  duplicatePlanId.siteContent.infoPages['subscription-plans']!.subscriptionPlans!.push({
    ...duplicatePlanId.siteContent.infoPages['subscription-plans']!.subscriptionPlans![0],
    name: 'Another plan',
  });
  assert.equal(isBundle(duplicatePlanId), false);

  const unapprovedPriceField = structuredClone(valid);
  Object.assign(unapprovedPriceField.siteContent.infoPages['subscription-plans']!.subscriptionPlans![0], { monthlyPrice: 999 });
  assert.equal(isBundle(unapprovedPriceField), false);

  const tooManyPlans = structuredClone(valid);
  tooManyPlans.siteContent.infoPages['subscription-plans']!.subscriptionPlans = Array.from({ length: 21 }, (_, index) => ({
    id: 'plan-' + index,
    name: 'Plan ' + index,
    audience: 'Residential',
    description: 'Draft plan',
    examples: [],
    active: false,
  }));
  assert.equal(isBundle(tooManyPlans), false);

  const unsafePropertyImage = structuredClone(valid);
  unsafePropertyImage.siteContent.propertyCategories![0].imageUrl = 'javascript:alert(1)';
  assert.equal(isBundle(unsafePropertyImage), false);

  const duplicatePropertyCategory = structuredClone(valid);
  duplicatePropertyCategory.siteContent.propertyCategories![4].value = 'Farm House';
  assert.equal(isBundle(duplicatePropertyCategory), false);

  const unknownPropertyField = structuredClone(valid);
  Object.assign(unknownPropertyField.siteContent.propertyCategories![0], { internalNote: 'private' });
  assert.equal(isBundle(unknownPropertyField), false);

  const oversizedPropertyIntroduction = structuredClone(valid);
  oversizedPropertyIntroduction.siteContent.propertyPageIntroduction = 'x'.repeat(1501);
  assert.equal(isBundle(oversizedPropertyIntroduction), false);

  const oversized = structuredClone(valid);
  oversized.siteContent.infoPages.faq!.contentText = 'x'.repeat(30001);
  assert.equal(isBundle(oversized), false);
});

test('CMS bundle permits image-less inactive gallery drafts but requires images for active items', () => {
  const inactiveDraft = structuredClone(validCmsBundle);
  inactiveDraft.siteContent.galleryItems![0].active = false;
  inactiveDraft.siteContent.galleryItems![0].imageUrl = '';
  assert.equal(isBundle(inactiveDraft), true);

  const activeWithoutImage = structuredClone(validCmsBundle);
  activeWithoutImage.siteContent.galleryItems![0].active = true;
  activeWithoutImage.siteContent.galleryItems![0].imageUrl = '';
  assert.equal(isBundle(activeWithoutImage), false);

  const inactiveWithUnsafeImage = structuredClone(validCmsBundle);
  inactiveWithUnsafeImage.siteContent.galleryItems![0].active = false;
  inactiveWithUnsafeImage.siteContent.galleryItems![0].imageUrl = 'javascript:alert(1)';
  assert.equal(isBundle(inactiveWithUnsafeImage), false);
});

test('CMS gallery supports optional accessible image descriptions with legacy title fallback', () => {
  const legacyGalleryItem = structuredClone(validCmsBundle);
  assert.equal(isBundle(legacyGalleryItem), true);

  const describedGalleryItem = structuredClone(validCmsBundle);
  Object.assign(describedGalleryItem.siteContent.galleryItems![0], { imageAlt: 'Portable office installed at a customer site' });
  assert.equal(isBundle(describedGalleryItem), true);

  const emptyAltText = structuredClone(validCmsBundle);
  Object.assign(emptyAltText.siteContent.galleryItems![0], { imageAlt: '' });
  assert.equal(isBundle(emptyAltText), true);

  const oversizedAltText = structuredClone(validCmsBundle);
  Object.assign(oversizedAltText.siteContent.galleryItems![0], { imageAlt: 'x'.repeat(301) });
  assert.equal(isBundle(oversizedAltText), false);

  const invalidAltText = structuredClone(validCmsBundle);
  Object.assign(invalidAltText.siteContent.galleryItems![0], { imageAlt: { text: 'not a string' } });
  assert.equal(isBundle(invalidAltText), false);
});

test('CMS bundle accepts explicit draft publication state and rejects invalid values', () => {
  const unpublishedDraft = structuredClone(validCmsBundle);
  Object.assign(unpublishedDraft.services[0], { published: false });
  assert.equal(isBundle(unpublishedDraft), true);

  const publishedService = structuredClone(validCmsBundle);
  Object.assign(publishedService.services[0], { published: true });
  assert.equal(isBundle(publishedService), true);

  const invalidPublicationState = structuredClone(validCmsBundle);
  Object.assign(invalidPublicationState.services[0], { published: 'false' });
  assert.equal(isBundle(invalidPublicationState), false);
});

test('CMS bundle rejects invalid nested service prices and unsafe image URLs', () => {
  const invalidPrice = structuredClone(validCmsBundle);
  invalidPrice.services[0].basePrice = -1;
  assert.equal(isBundle(invalidPrice), false);

  const unsafeImage = structuredClone(validCmsBundle);
  unsafeImage.services[0].imageUrl = 'javascript:alert(1)';
  assert.equal(isBundle(unsafeImage), false);

  const insecureServiceImage = structuredClone(validCmsBundle);
  insecureServiceImage.services[0].imageUrl = 'http://example.test/service.jpg';
  assert.equal(isBundle(insecureServiceImage), false);

  const insecureClientLogo = structuredClone(validCmsBundle);
  insecureClientLogo.siteContent.clients![0].logoUrl = 'http://example.test/logo.png';
  assert.equal(isBundle(insecureClientLogo), false);

  const whitespaceServiceImage = structuredClone(validCmsBundle);
  whitespaceServiceImage.services[0].imageUrl = ' https://example.test/service.jpg';
  assert.equal(isBundle(whitespaceServiceImage), false);

  const whitespaceClientLogo = structuredClone(validCmsBundle);
  whitespaceClientLogo.siteContent.clients![0].logoUrl = 'https://example.test/logo.png ';
  assert.equal(isBundle(whitespaceClientLogo), false);

  const whitespaceGalleryImage = structuredClone(validCmsBundle);
  whitespaceGalleryImage.siteContent.galleryItems![0].imageUrl = ' https://example.test/gallery.jpg';
  assert.equal(isBundle(whitespaceGalleryImage), false);

  const credentialedLogo = structuredClone(validCmsBundle);
  credentialedLogo.siteContent.clients![0].logoUrl = 'https://user:password@example.test/logo.png';
  assert.equal(isBundle(credentialedLogo), false);

  const insecureWebsite = structuredClone(validCmsBundle);
  insecureWebsite.siteContent.clients![0].websiteUrl = 'http://example.test/';
  assert.equal(isBundle(insecureWebsite), false);

  const whitespaceWebsite = structuredClone(validCmsBundle);
  whitespaceWebsite.siteContent.clients![0].websiteUrl = ' https://example.test/';
  assert.equal(isBundle(whitespaceWebsite), false);

  const credentialedWebsite = structuredClone(validCmsBundle);
  credentialedWebsite.siteContent.clients![0].websiteUrl = 'https://user:password@example.test/';
  assert.equal(isBundle(credentialedWebsite), false);
});

test('CMS bundle rejects invalid offers and malformed public trust content', () => {
  const invalidOffer = structuredClone(validCmsBundle);
  invalidOffer.offers[0].discountPercentage = 150;
  assert.equal(isBundle(invalidOffer), false);

  const zeroDiscount = structuredClone(validCmsBundle);
  zeroDiscount.offers[0].discountPercentage = 0;
  assert.equal(isBundle(zeroDiscount), false);

  const excessiveDiscount = structuredClone(validCmsBundle);
  excessiveDiscount.offers[0].discountPercentage = 51;
  assert.equal(isBundle(excessiveDiscount), false);

  const lowercaseCouponCode = structuredClone(validCmsBundle);
  lowercaseCouponCode.offers[0].code = 'welcome';
  assert.equal(isBundle(lowercaseCouponCode), false);

  const spacedCouponCode = structuredClone(validCmsBundle);
  spacedCouponCode.offers[0].code = 'WELCOME OFFER';
  assert.equal(isBundle(spacedCouponCode), false);

  const shortCouponCode = structuredClone(validCmsBundle);
  shortCouponCode.offers[0].code = 'A';
  assert.equal(isBundle(shortCouponCode), false);

  const invalidTestimonial = structuredClone(validCmsBundle);
  invalidTestimonial.siteContent.testimonials[0].rating = 9;
  assert.equal(isBundle(invalidTestimonial), false);

  const unexpectedPublicField = {
    ...structuredClone(validCmsBundle),
    siteContent: { ...structuredClone(validCmsBundle.siteContent), privateApiKey: 'must-not-be-published' },
  };
  assert.equal(isBundle(unexpectedPublicField), false);
});

test('CMS bundle validates optional service detail fields and indicative price ranges', () => {
  assert.equal(isBundle(validCmsBundle), true);

  const reversedPriceRange = structuredClone(validCmsBundle);
  reversedPriceRange.services[0].indicativePriceMin = 901;
  assert.equal(isBundle(reversedPriceRange), false);

  const negativeReferencePrice = structuredClone(validCmsBundle);
  negativeReferencePrice.services[0].indicativePriceMax = -1;
  assert.equal(isBundle(negativeReferencePrice), false);

  const oversizedFaqList = structuredClone(validCmsBundle);
  oversizedFaqList.services[0].faqs = Array.from({ length: 31 }, () => 'Question');
  assert.equal(isBundle(oversizedFaqList), false);

  const oversizedDetail = structuredClone(validCmsBundle);
  oversizedDetail.services[0].benefits = ['x'.repeat(1001)];
  assert.equal(isBundle(oversizedDetail), false);

  const extraServicePrivateField = structuredClone(validCmsBundle);
  Object.assign(extraServicePrivateField.services[0], { internalMargin: 45 });
  assert.equal(isBundle(extraServicePrivateField), false);
});

test('CMS bundle rejects unexpected nested fields and impossible offer dates', () => {
  const extraServiceField = structuredClone(validCmsBundle);
  (extraServiceField.services[0] as typeof extraServiceField.services[0] & { apiKey?: string }).apiKey = 'must-not-be-persisted';
  assert.equal(isBundle(extraServiceField), false);

  const extraOfferField = structuredClone(validCmsBundle);
  (extraOfferField.offers[0] as typeof extraOfferField.offers[0] & { internalNote?: string }).internalNote = 'private';
  assert.equal(isBundle(extraOfferField), false);

  const extraTestimonialField = structuredClone(validCmsBundle);
  Object.assign(extraTestimonialField.siteContent.testimonials![0], { email: 'private@example.test' });
  assert.equal(isBundle(extraTestimonialField), false);

  const extraClientField = structuredClone(validCmsBundle);
  Object.assign(extraClientField.siteContent.clients![0], { apiToken: 'private' });
  assert.equal(isBundle(extraClientField), false);

  const insecureGalleryImage = structuredClone(validCmsBundle);
  insecureGalleryImage.siteContent.galleryItems![0].imageUrl = 'http://example.test/gallery.jpg';
  assert.equal(isBundle(insecureGalleryImage), false);

  const invalidGalleryCategory = structuredClone(validCmsBundle);
  invalidGalleryCategory.siteContent.galleryItems![0].category = 'Private';
  assert.equal(isBundle(invalidGalleryCategory), false);

  const impossibleDate = structuredClone(validCmsBundle);
  impossibleDate.offers[0].validUntil = '2027-02-31';
  assert.equal(isBundle(impossibleDate), false);
});

test('CMS bundle enforces collection limits and rejects unexpected top-level fields', () => {
  const tooManyServices = structuredClone(validCmsBundle);
  tooManyServices.services = Array.from({ length: 201 }, (_, index) => ({
    ...validCmsBundle.services[0],
    id: `service-${index}`,
  }));
  assert.equal(isBundle(tooManyServices), false);

  const tooManyOffers = structuredClone(validCmsBundle);
  tooManyOffers.offers = Array.from({ length: 101 }, (_, index) => ({
    ...validCmsBundle.offers[0],
    id: `offer-${index}`,
  }));
  assert.equal(isBundle(tooManyOffers), false);

  const tooManyTestimonials = structuredClone(validCmsBundle);
  tooManyTestimonials.siteContent.testimonials = Array.from({ length: 101 }, (_, index) => ({
    ...validCmsBundle.siteContent.testimonials![0],
    id: `testimonial-${index}`,
  }));
  assert.equal(isBundle(tooManyTestimonials), false);

  const tooManyClients = structuredClone(validCmsBundle);
  tooManyClients.siteContent.clients = Array.from({ length: 101 }, (_, index) => ({
    ...validCmsBundle.siteContent.clients![0],
    id: `client-${index}`,
  }));
  assert.equal(isBundle(tooManyClients), false);

  const tooManyGalleryItems = structuredClone(validCmsBundle);
  tooManyGalleryItems.siteContent.galleryItems = Array.from({ length: 101 }, (_, index) => ({
    ...validCmsBundle.siteContent.galleryItems![0],
    id: `gallery-${index}`,
  }));
  assert.equal(isBundle(tooManyGalleryItems), false);

  const extraField = { ...validCmsBundle, internal: true };
  assert.equal(isBundle(extraField), false);
});


test('CMS bundle rejects duplicate IDs in every rendered collection', () => {
  const duplicateService = structuredClone(validCmsBundle);
  duplicateService.services.push({ ...duplicateService.services[0] });
  assert.equal(isBundle(duplicateService), false);

  const duplicateOffer = structuredClone(validCmsBundle);
  duplicateOffer.offers.push({ ...duplicateOffer.offers[0] });
  assert.equal(isBundle(duplicateOffer), false);

  const duplicateOfferCode = structuredClone(validCmsBundle);
  duplicateOfferCode.offers.push({ ...duplicateOfferCode.offers[0], id: 'offer-2', code: ' welcome ' });
  assert.equal(isBundle(duplicateOfferCode), false);

  const duplicateTestimonial = structuredClone(validCmsBundle);
  duplicateTestimonial.siteContent.testimonials!.push({ ...duplicateTestimonial.siteContent.testimonials![0] });
  assert.equal(isBundle(duplicateTestimonial), false);

  const duplicateClient = structuredClone(validCmsBundle);
  duplicateClient.siteContent.clients!.push({ ...duplicateClient.siteContent.clients![0] });
  assert.equal(isBundle(duplicateClient), false);

  const duplicateGalleryItem = structuredClone(validCmsBundle);
  duplicateGalleryItem.siteContent.galleryItems!.push({ ...duplicateGalleryItem.siteContent.galleryItems![0] });
  assert.equal(isBundle(duplicateGalleryItem), false);
});


test('public CMS read fails closed when stored bundle does not match the published schema', async () => {
  const pool = {
    query: async () => ({ rows: [{ content: { services: [], offers: [], siteContent: { privateApiKey: 'must-not-be-served' } } }], rowCount: 1 }),
  } as unknown as Pool;
  const app = express();
  app.use('/api/cms', createCmsRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start CMS test server');
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/cms`);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { error: 'Site content is temporarily unavailable.' });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('CMS admin write rejects unauthenticated requests before opening a database transaction', async () => {
  let connectCalls = 0;
  const pool = {
    query: async () => ({ rows: [], rowCount: 0 }),
    connect: async () => {
      connectCalls += 1;
      throw new Error('Unauthenticated CMS write must not open a transaction');
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/cms', createCmsRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start CMS test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const response = await fetch(`${baseUrl}/api/cms`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
      },
      body: JSON.stringify({ bundle: validCmsBundle }),
    });
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { error: 'Authentication required.' });
    assert.equal(connectCalls, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('CMS admin write rolls back and releases its client when the content upsert fails', async () => {
  const statements: string[] = [];
  let releaseCalls = 0;
  const pool = {
    query: async () => ({
      rows: [{
        id: '123e4567-e89b-42d3-a456-426614174001',
        email: 'admin@example.test',
        full_name: 'Test Admin',
        phone: null,
        company_name: null,
        role: 'admin',
        status: 'active',
        password_hash: 'not-used',
        created_at: new Date('2026-12-18T00:00:00.000Z'),
        last_login_at: null,
      }],
    }),
    connect: async () => ({
      query: async (sql: string) => {
        statements.push(sql.replace(/\s+/g, ' ').trim().match(/^INSERT INTO ([\w]+)/)?.[1] ?? sql.trim());
        if (sql.includes('INSERT INTO site_content')) throw new Error('simulated content upsert failure');
        return { rows: [], rowCount: 1 };
      },
      release: () => { releaseCalls += 1; },
    }),
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/cms', createCmsRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start CMS test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const response = await fetch(`${baseUrl}/api/cms`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify({ bundle: validCmsBundle }),
    });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(statements, ['BEGIN', 'site_content', 'ROLLBACK']);
    assert.equal(releaseCalls, 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('CMS admin write rolls back published content when audit logging fails', async () => {
  const statements: string[] = [];
  let releaseCalls = 0;
  const pool = {
    query: async () => ({
      rows: [{
        id: '123e4567-e89b-42d3-a456-426614174001',
        email: 'admin@example.test',
        full_name: 'Test Admin',
        phone: null,
        company_name: null,
        role: 'admin',
        status: 'active',
        password_hash: 'not-used',
        created_at: new Date('2026-12-18T00:00:00.000Z'),
        last_login_at: null,
      }],
    }),
    connect: async () => ({
      query: async (sql: string) => {
        const statement = sql.replace(/\s+/g, ' ').trim();
        const operation = statement.match(/^(BEGIN|COMMIT|ROLLBACK)/)?.[1] ?? statement.match(/^INSERT INTO ([A-Za-z_]+)/)?.[1] ?? statement;
        statements.push(operation);
        if (sql.includes('INSERT INTO audit_log')) throw new Error('simulated audit log failure');
        return { rows: [], rowCount: 1 };
      },
      release: () => { releaseCalls += 1; },
    }),
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/cms', createCmsRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start CMS test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const response = await fetch(`${baseUrl}/api/cms`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify({ bundle: validCmsBundle }),
    });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { error: 'Unable to save site content.' });
    assert.deepEqual(statements, ['BEGIN', 'site_content', 'audit_log', 'ROLLBACK']);
    assert.equal(statements.includes('COMMIT'), false);
    assert.equal(releaseCalls, 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('public CMS successful reads are not cacheable', async () => {
  const pool = {
    query: async () => ({ rows: [{ content: validCmsBundle }], rowCount: 1 }),
  } as unknown as Pool;
  const app = express();
  app.use('/api/cms', createCmsRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start CMS test server');
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/cms`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { bundle: validCmsBundle });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('public CMS unavailable response is not cacheable', async () => {
  const app = express();
  app.use('/api/cms', createCmsRouter(null));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start CMS test server');
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/cms`);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('public CMS read is restricted to the explicitly published public bundle', async () => {
  let queryText = '';
  const pool = {
    query: async (sql: string) => {
      queryText = sql.replace(/\s+/g, ' ').trim();
      return { rows: [{ content: validCmsBundle }], rowCount: 1 };
    },
  } as unknown as Pool;
  const app = express();
  app.use('/api/cms', createCmsRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start CMS test server');
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/cms`);
    assert.equal(response.status, 200);
    assert.match(queryText, /content_key = 'public_bundle'/);
    assert.match(queryText, /is_public = true/);
    assert.match(queryText, /LIMIT 1$/);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
