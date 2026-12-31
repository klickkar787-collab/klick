import { Router, Request, Response, RequestHandler } from 'express';
import type { Pool } from 'pg';
import { requireAuthenticated } from './authRoutes.ts';
import { isValidDateOnly } from '../utils/dateOnly.ts';
import { MAX_OFFER_CATALOG_ITEMS } from '../utils/offerCatalogLimit.ts';
import { MAX_SERVICE_CATALOG_ITEMS } from '../utils/serviceCatalogLimit.ts';

function isSameOrigin(req: Request): boolean {
  const origin = req.get('origin');
  const host = req.get('host');
  if (!origin || !host) return false;
  try {
    const parsedOrigin = new URL(origin);
    const expectedOrigin = new URL(`${req.protocol}://${host}`);
    return parsedOrigin.origin === expectedOrigin.origin
      && parsedOrigin.username === ''
      && parsedOrigin.password === ''
      && parsedOrigin.pathname === '/'
      && parsedOrigin.search === ''
      && parsedOrigin.hash === '';
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isText(value: unknown, maxLength: number, allowEmpty = false): value is string {
  return typeof value === 'string'
    && value.length <= maxLength
    && (allowEmpty || value.trim().length > 0);
}

function isOptionalText(value: unknown, maxLength: number): boolean {
  return value === undefined || isText(value, maxLength, true);
}

function isOptionalBoolean(value: unknown): boolean {
  return value === undefined || typeof value === 'boolean';
}

function hasOnlyKeys(value: Record<string, unknown>, allowedKeys: string[]): boolean {
  return Object.keys(value).every((key) => allowedKeys.includes(key));
}

function hasUniqueIds(items: unknown[]): boolean {
  const ids = items.map((item) => isRecord(item) ? item.id : undefined);
  return ids.every((id): id is string => typeof id === 'string')
    && new Set(ids).size === ids.length;
}

function hasUniqueOfferCodes(items: unknown[]): boolean {
  const codes = items.map((item) => isRecord(item) && typeof item.code === 'string' ? item.code.trim().toUpperCase() : undefined);
  return codes.every((code): code is string => !!code)
    && new Set(codes).size === codes.length;
}

function isDateOnly(value: string): boolean {
  return isValidDateOnly(value);
}

function isOptionalUrl(value: unknown): boolean {
  if (value === undefined || value === '') return true;
  if (typeof value !== 'string' || value.length > 2048 || value.trim() !== value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

function isOptionalHttpsUrl(value: unknown): boolean {
  if (value === undefined || value === '') return true;
  if (typeof value !== 'string' || value.length > 2048 || value.trim() !== value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

function isService(value: unknown): boolean {
  if (!isRecord(value) || !hasOnlyKeys(value, ['id', 'name', 'category', 'hsnSac', 'description', 'basePrice', 'unit', 'imageUrl', 'features', 'popular', 'itemType', 'inStock', 'priceOnRequest', 'published', 'estimatedDuration', 'benefits', 'included', 'excluded', 'process', 'faqs', 'indicativePriceMin', 'indicativePriceMax', 'pricingNote'])) return false;
  return isText(value.id, 120)
    && isText(value.name, 200)
    && isText(value.category, 120)
    && isText(value.hsnSac, 40, true)
    && isText(value.description, 4000, true)
    && typeof value.basePrice === 'number'
    && Number.isFinite(value.basePrice)
    && value.basePrice >= 0
    && isText(value.unit, 80, true)
    && isText(value.imageUrl, 2048, true)
    && isOptionalHttpsUrl(value.imageUrl)
    && Array.isArray(value.features)
    && value.features.length <= 50
    && value.features.every((feature) => isText(feature, 500, true))
    && isOptionalBoolean(value.popular)
    && (value.itemType === undefined || ['service', 'product', 'jobwork'].includes(String(value.itemType)))
    && isOptionalBoolean(value.inStock)
    && isOptionalBoolean(value.priceOnRequest)
    && isOptionalBoolean(value.published)
    && isOptionalText(value.estimatedDuration, 120)
    && ['benefits', 'included', 'excluded', 'process', 'faqs'].every((key) =>
      value[key] === undefined || (Array.isArray(value[key]) && value[key].length <= 30
        && value[key].every((entry) => isText(entry, 1000, true))))
    && (value.indicativePriceMin === undefined || (typeof value.indicativePriceMin === 'number' && Number.isFinite(value.indicativePriceMin) && value.indicativePriceMin >= 0))
    && (value.indicativePriceMax === undefined || (typeof value.indicativePriceMax === 'number' && Number.isFinite(value.indicativePriceMax) && value.indicativePriceMax >= 0))
    && (value.indicativePriceMin === undefined || value.indicativePriceMax === undefined || value.indicativePriceMax >= value.indicativePriceMin)
    && isOptionalText(value.pricingNote, 500);
}

function isOffer(value: unknown): boolean {
  if (!isRecord(value) || !hasOnlyKeys(value, ['id', 'code', 'title', 'discountPercentage', 'maxDiscount', 'description', 'validUntil', 'active', 'serviceCategory'])) return false;
  return isText(value.id, 120)
    && typeof value.code === 'string'
    && /^[A-Z0-9_-]{2,80}$/.test(value.code)
    && isText(value.title, 200)
    && typeof value.discountPercentage === 'number'
    && Number.isFinite(value.discountPercentage)
    && value.discountPercentage >= 1
    && value.discountPercentage <= 50
    && (value.maxDiscount === undefined
      || (typeof value.maxDiscount === 'number' && Number.isFinite(value.maxDiscount) && value.maxDiscount >= 0))
    && isText(value.description, 2000, true)
    && isText(value.validUntil, 10)
    && isDateOnly(value.validUntil)
    && typeof value.active === 'boolean'
    && isOptionalText(value.serviceCategory, 120);
}

function isTestimonial(value: unknown): boolean {
  if (!isRecord(value) || !hasOnlyKeys(value, ['id', 'quote', 'author', 'role', 'company', 'rating', 'active'])) return false;
  return isText(value.id, 120)
    && isText(value.quote, 3000)
    && isText(value.author, 200)
    && isOptionalText(value.role, 200)
    && isOptionalText(value.company, 200)
    && (value.rating === undefined
      || (typeof value.rating === 'number' && Number.isInteger(value.rating) && value.rating >= 1 && value.rating <= 5))
    && isOptionalBoolean(value.active);
}

function isGalleryItem(value: unknown): boolean {
  if (!isRecord(value) || !hasOnlyKeys(value, ['id', 'title', 'category', 'imageUrl', 'imageAlt', 'description', 'active'])) return false;
  return isText(value.id, 120)
    && isText(value.title, 200)
    && ['Prefabrication', 'Fabrication', 'Automation', 'Security', 'Services'].includes(String(value.category))
    // Inactive gallery drafts may be saved before their image is ready.
    // Published (or unspecified-active) items must still have a valid image URL.
    && (value.active === false ? isText(value.imageUrl, 2048, true) : isText(value.imageUrl, 2048))
    && isOptionalHttpsUrl(value.imageUrl)
    && isOptionalText(value.imageAlt, 300)
    && isOptionalText(value.description, 2000)
    && isOptionalBoolean(value.active);
}

function isClient(value: unknown): boolean {
  if (!isRecord(value) || !hasOnlyKeys(value, ['id', 'name', 'logoUrl', 'websiteUrl', 'active'])) return false;
  return isText(value.id, 120)
    && isText(value.name, 200)
    && isOptionalHttpsUrl(value.logoUrl)
    && isOptionalUrl(value.websiteUrl)
    && isOptionalBoolean(value.active);
}


const PROPERTY_CATEGORY_VALUES = [
  'Residential Property',
  'Commercial Property',
  'Industrial Property',
  'Farm House',
  'Agricultural Property',
] as const;

function isPropertyCategoryContent(value: unknown): boolean {
  return isRecord(value)
    && hasOnlyKeys(value, ['value', 'title', 'description', 'imageUrl', 'imageAlt'])
    && PROPERTY_CATEGORY_VALUES.includes(value.value as typeof PROPERTY_CATEGORY_VALUES[number])
    && isText(value.title, 120)
    && isText(value.description, 1500)
    && isText(value.imageUrl, 2048)
    && isOptionalHttpsUrl(value.imageUrl)
    && isText(value.imageAlt, 200);
}

const INFO_PAGE_KEYS = ['faq', 'blog', 'terms', 'privacy', 'partner-agreement', 'disclaimers', 'subscription-plans'];
const MANAGED_SITE_PAGE_KEYS = ['home', 'about', 'services', 'how-it-works', 'why-choose-us', 'trust', 'contact', 'prefabrication', 'fabrication', 'automation', 'security', 'maintenance', 'renovation', 'construction', 'property'];

function isInfoPageFaqItem(value: unknown): boolean {
  return isRecord(value)
    && hasOnlyKeys(value, ['question', 'answer'])
    && isText(value.question, 300, true)
    && isText(value.answer, 3000, true);
}

function isInfoPageBlogPost(value: unknown): boolean {
  return isRecord(value)
    && hasOnlyKeys(value, ['category', 'readTime', 'title', 'summary', 'imageUrl', 'content'])
    && isText(value.category, 80, true)
    && isText(value.readTime, 40, true)
    && isText(value.title, 200, true)
    && isText(value.summary, 1000, true)
    && isOptionalHttpsUrl(value.imageUrl)
    && isText(value.content, 12000, true);
}

function isInfoPageSubscriptionPlan(value: unknown): boolean {
  return isRecord(value)
    && hasOnlyKeys(value, ['id', 'name', 'audience', 'description', 'examples', 'active'])
    && isText(value.id, 80)
    && isText(value.name, 120)
    && isText(value.audience, 200)
    && isText(value.description, 1500)
    && Array.isArray(value.examples)
    && value.examples.length <= 20
    && value.examples.every((example) => isText(example, 500))
    && isOptionalBoolean(value.active);
}

function isInfoPageContent(value: unknown): boolean {
  if (!isRecord(value) || !hasOnlyKeys(value, ['eyebrow', 'title', 'introduction', 'heroImageUrl', 'contentText', 'faqItems', 'blogPosts', 'subscriptionPlans'])) return false;
  return isText(value.eyebrow, 120, true)
    && isText(value.title, 200, true)
    && isText(value.introduction, 4000, true)
    && isOptionalHttpsUrl(value.heroImageUrl)
    && isText(value.contentText, 30000, true)
    && (value.faqItems === undefined || (Array.isArray(value.faqItems) && value.faqItems.length <= 100 && value.faqItems.every(isInfoPageFaqItem)))
    && (value.blogPosts === undefined || (Array.isArray(value.blogPosts) && value.blogPosts.length <= 100 && value.blogPosts.every(isInfoPageBlogPost)))
    && (value.subscriptionPlans === undefined || (Array.isArray(value.subscriptionPlans) && value.subscriptionPlans.length <= 20 && value.subscriptionPlans.every(isInfoPageSubscriptionPlan) && hasUniqueIds(value.subscriptionPlans)));
}

function isManagedSitePageBlock(value: unknown): boolean {
  return isRecord(value)
    && hasOnlyKeys(value, ['id', 'title', 'body', 'imageUrl', 'imageAlt', 'active'])
    && isText(value.id, 120)
    && isText(value.title, 200, true)
    && isText(value.body, 4000, true)
    && isOptionalHttpsUrl(value.imageUrl)
    && isText(value.imageAlt, 300, true)
    && isOptionalBoolean(value.active);
}

function isManagedSitePageContent(value: unknown): boolean {
  return isRecord(value)
    && hasOnlyKeys(value, ['eyebrow', 'title', 'introduction', 'heroImageUrl', 'contentText', 'blocks'])
    && isText(value.eyebrow, 120, true)
    && isText(value.title, 200, true)
    && isText(value.introduction, 4000, true)
    && isOptionalHttpsUrl(value.heroImageUrl)
    && isText(value.contentText, 30000, true)
    && Array.isArray(value.blocks)
    && value.blocks.length <= 30
    && value.blocks.every(isManagedSitePageBlock)
    && hasUniqueIds(value.blocks);
}

export function isBundle(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  const siteContent = value.siteContent;
  if (!isRecord(siteContent)) return false;

  const siteTextFields = [
    'heroTagline',
    'heroHeadline',
    'heroSubheadline',
    'announcementBar',
    'aboutHeadline',
    'aboutDescription',
    'footerNotice',
  ];
  const optionalSiteFields = ['testimonials', 'clients', 'galleryItems', 'infoPages', 'managedPages', 'propertyPageHeadline', 'propertyPageIntroduction', 'propertyCategories'];
  if (!Object.keys(siteContent).every((key) => siteTextFields.includes(key) || optionalSiteFields.includes(key))) return false;
  if (!siteTextFields.every((key) => isText(siteContent[key], 4000, true))) return false;
  if (!isOptionalText(siteContent.propertyPageHeadline, 200)
    || !isOptionalText(siteContent.propertyPageIntroduction, 1500)) return false;
  if (siteContent.testimonials !== undefined
    && (!Array.isArray(siteContent.testimonials) || siteContent.testimonials.length > 100 || !siteContent.testimonials.every(isTestimonial) || !hasUniqueIds(siteContent.testimonials))) return false;
  if (siteContent.clients !== undefined
    && (!Array.isArray(siteContent.clients) || siteContent.clients.length > 100 || !siteContent.clients.every(isClient) || !hasUniqueIds(siteContent.clients))) return false;
  if (siteContent.galleryItems !== undefined
    && (!Array.isArray(siteContent.galleryItems) || siteContent.galleryItems.length > 100 || !siteContent.galleryItems.every(isGalleryItem) || !hasUniqueIds(siteContent.galleryItems))) return false;
  if (siteContent.propertyCategories !== undefined) {
    if (!Array.isArray(siteContent.propertyCategories) || siteContent.propertyCategories.length !== PROPERTY_CATEGORY_VALUES.length
      || !siteContent.propertyCategories.every(isPropertyCategoryContent)) return false;
    const values = siteContent.propertyCategories.map((item) => isRecord(item) ? item.value : undefined);
    if (new Set(values).size !== PROPERTY_CATEGORY_VALUES.length) return false;
  }
  if (siteContent.infoPages !== undefined
    && (!isRecord(siteContent.infoPages)
      || !Object.keys(siteContent.infoPages).every((key) => INFO_PAGE_KEYS.includes(key))
      || !Object.values(siteContent.infoPages).every(isInfoPageContent))) return false;
  if (siteContent.managedPages !== undefined
    && (!isRecord(siteContent.managedPages)
      || !Object.keys(siteContent.managedPages).every((key) => MANAGED_SITE_PAGE_KEYS.includes(key))
      || !Object.values(siteContent.managedPages).every(isManagedSitePageContent))) return false;

  return Array.isArray(value.services)
    && value.services.length <= MAX_SERVICE_CATALOG_ITEMS
    && value.services.every(isService)
    && hasUniqueIds(value.services)
    && Array.isArray(value.offers)
    && value.offers.length <= MAX_OFFER_CATALOG_ITEMS
    && value.offers.every(isOffer)
    && hasUniqueIds(value.offers)
    && hasUniqueOfferCodes(value.offers)
    && Object.keys(value).every((key) => ['services', 'offers', 'siteContent'].includes(key));
}

export function createCmsRouter(pool: Pool | null): Router {
  const router = Router();

  router.get('/', async (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!pool) return res.status(503).json({ error: 'CMS service is temporarily unavailable.' });
    try {
      const result = await pool.query<{ content: Record<string, unknown> }>(
        "SELECT content FROM site_content WHERE content_key = 'public_bundle' AND is_public = true LIMIT 1",
      );
      const content = result.rows[0]?.content ?? null;
      if (content !== null && !isBundle(content)) {
        console.error('Public CMS read rejected invalid stored bundle.');
        return res.status(503).json({ error: 'Site content is temporarily unavailable.' });
      }
      return res.json({ bundle: content });
    } catch (error) {
      console.error('Public CMS read failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to load site content.' });
    }
  });

  const adminOnly: RequestHandler = pool
    ? requireAuthenticated(pool, 'admin')
    : (_req, res) => { res.status(503).json({ error: 'CMS service is temporarily unavailable.' }); };

  router.put('/', (_req: Request, res: Response, next: (error?: unknown) => void) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  }, adminOnly, async (req: Request, res: Response) => {
    if (!pool) return res.status(503).json({ error: 'CMS service is temporarily unavailable.' });
    if (!isSameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
    const bundle = req.body?.bundle;
    if (!isBundle(bundle)) return res.status(400).json({ error: 'Invalid CMS content bundle.' });
    try {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `INSERT INTO site_content (content_key, content, is_public, updated_by)
           VALUES ('public_bundle', $1::jsonb, true, $2)
           ON CONFLICT (content_key) DO UPDATE
           SET content = EXCLUDED.content, is_public = true, updated_by = EXCLUDED.updated_by, updated_at = now()`,
          [JSON.stringify(bundle), res.locals.authUser.id],
        );
        await client.query(
          `INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, metadata)
           VALUES ($1, 'cms.updated', 'site_content', 'public_bundle', $2)`,
          [res.locals.authUser.id, JSON.stringify({
            service_count: (bundle.services as unknown[]).length,
            offer_count: (bundle.offers as unknown[]).length,
            site_content_fields: Object.keys(bundle.siteContent as Record<string, unknown>).length,
          })],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
      return res.json({ success: true });
    } catch (error) {
      console.error('Admin CMS write failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to save site content.' });
    }
  });

  return router;
}
