import { Router, Request, Response } from 'express';
import type { Pool, PoolClient } from 'pg';
import { requireAuthenticated } from './authRoutes.ts';
import { isSharedRateLimited } from './sharedRateLimit.ts';

const CATEGORIES = new Set([
  'Residential Property',
  'Commercial Property',
  'Industrial Property',
  'Farm House',
  'Agricultural Property',
]);
const AVAILABILITY = 'Available for Sale';
const MAX_IMAGES = 10;
const MAX_TEXT = 12000;
const ENQUIRY_WINDOW_MS = 10 * 60 * 1000;
const ENQUIRY_MAX_ATTEMPTS = 5;

type PropertyInput = {
  title: string;
  category: string;
  location: string;
  plotArea: string;
  builtUpArea: string;
  askingPrice: number | null;
  availability: string;
  imageUrl: string;
  additionalImages: string[];
  description: string;
  features: string[];
  isSample: boolean;
  isPublished: boolean;
};

function sameOrigin(req: Request): boolean {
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

function safeText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function isOptionalBoundedText(value: unknown, max: number): boolean {
  return value === undefined || value === null || (typeof value === 'string' && value.length <= max);
}

function hasValidLeadLengths(body: Record<string, unknown>): boolean {
  const boundedFields: Array<[string, number]> = [
    ['name', 120], ['phone', 20], ['serviceRequired', 220],
    ['location', 240], ['budget', 80], ['message', 2000],
  ];
  if (!boundedFields.every(([key, max]) => isOptionalBoundedText(body[key], max))) return false;
  if (body.chatHistory === undefined) return true;
  if (!Array.isArray(body.chatHistory) || body.chatHistory.length > 20) return false;
  return body.chatHistory.every((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return true;
    const message = (entry as Record<string, unknown>).message;
    return isOptionalBoundedText(message, 2000);
  });
}

function validUuid(value: unknown): value is string {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function validCursorTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return false;
  const parsed = new Date(value);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString() === value;
}

function safeImageUrl(value: unknown): string {
  if (typeof value !== 'string' || !value || value.length > 2048 || value.trim() !== value) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.toString() : '';
  } catch { return ''; }
}

function parseProperty(value: unknown): PropertyInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  // Reject overlong values rather than silently saving a truncated version of an admin submission.
  if (typeof raw.title !== 'string' || raw.title.length > 180
    || typeof raw.category !== 'string' || raw.category.length > 60
    || typeof raw.location !== 'string' || raw.location.length > 240
    || !isOptionalBoundedText(raw.availability, 40)
    || !isOptionalBoundedText(raw.plotArea, 120)
    || !isOptionalBoundedText(raw.builtUpArea, 120)
    || !isOptionalBoundedText(raw.description, MAX_TEXT)
    || (raw.isSample !== undefined && typeof raw.isSample !== 'boolean')
    || (raw.isPublished !== undefined && typeof raw.isPublished !== 'boolean')) return null;
  const title = safeText(raw.title, 180);
  const category = safeText(raw.category, 60);
  const location = safeText(raw.location, 240);
  const availability = safeText(raw.availability, 40) || AVAILABILITY;
  const priceValue = raw.askingPrice;
  const normalizedPrice = typeof priceValue === 'string' ? priceValue.trim() : priceValue;
  const askingPrice = normalizedPrice === null || normalizedPrice === undefined || normalizedPrice === ''
    ? null
    : typeof normalizedPrice === 'number'
      ? normalizedPrice
      : typeof normalizedPrice === 'string' && /^\d+(?:\.\d{1,2})?$/.test(normalizedPrice)
        ? Number(normalizedPrice)
        : Number.NaN;
  if (raw.imageUrl !== undefined && raw.imageUrl !== null
    && (typeof raw.imageUrl !== 'string' || raw.imageUrl.length > 2048)) return null;
  const rawImageUrl = typeof raw.imageUrl === 'string' ? raw.imageUrl : '';
  const imageUrl = safeImageUrl(rawImageUrl);
  if (raw.additionalImages !== undefined && (!Array.isArray(raw.additionalImages) || raw.additionalImages.length > MAX_IMAGES)) return null;
  const rawAdditionalImages = Array.isArray(raw.additionalImages) ? raw.additionalImages : [];
  if (rawAdditionalImages.some((item) => typeof item !== 'string' || !item.trim() || item.length > 2048)) return null;
  const additionalImages = rawAdditionalImages.map((item) => safeImageUrl(item));
  if (raw.features !== undefined && (!Array.isArray(raw.features) || raw.features.length > 30)) return null;
  const rawFeatures = Array.isArray(raw.features) ? raw.features : [];
  if (rawFeatures.some((item) => typeof item !== 'string' || !item.trim() || item.length > 240)) return null;
  const features = rawFeatures.map((item) => safeText(item, 240));
  if (!title || !category || !CATEGORIES.has(category) || !location) return null;
  if (availability !== AVAILABILITY) return null;
  if (askingPrice !== null && (!Number.isFinite(askingPrice) || askingPrice < 0 || askingPrice > 999999999999
    || Math.abs(askingPrice * 100 - Math.round(askingPrice * 100)) > 1e-7)) return null;
  if ((rawImageUrl && !imageUrl) || rawAdditionalImages.some((value, index) => safeText(value, 2048) && !additionalImages[index])) return null;
  const description = safeText(raw.description, MAX_TEXT);
  return {
    title, category, location,
    plotArea: safeText(raw.plotArea, 120),
    builtUpArea: safeText(raw.builtUpArea, 120),
    askingPrice,
    availability,
    imageUrl,
    additionalImages: additionalImages.filter(Boolean),
    description,
    features,
    isSample: raw.isSample === true,
    isPublished: raw.isPublished === true,
  };
}

function toClient(row: Record<string, any>) {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    location: row.location,
    plotArea: row.plot_area || '',
    builtUpArea: row.built_up_area || '',
    askingPrice: row.asking_price === null ? null : Number(row.asking_price),
    availability: row.availability,
    imageUrl: row.image_url || '',
    additionalImages: row.additional_images || [],
    description: row.description || '',
    features: row.features || [],
    isSample: row.is_sample === true,
    isPublished: row.is_published === true,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const SELECT_FIELDS = `id, title, category, location, plot_area, built_up_area,
  asking_price, availability, image_url, additional_images, description,
  features, is_sample, is_published, created_at, updated_at`;

export function createPropertyRouter(pool: Pool | null, maxRateLimitEntries = 10_000): Router {
  const router = Router();
  void maxRateLimitEntries;
  router.use(['/admin', '/enquiries/admin'], (_req: Request, res: Response, next: (error?: unknown) => void) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  if (!pool) {
    router.get('/', (_req, res) => res.status(503).json({ error: 'Property service unavailable.' }));
    router.all('/', (_req, res) => res.status(503).json({ error: 'Property service unavailable.' }));
    return router;
  }

  router.post('/enquiries', async (req: Request, res: Response) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
    // Count every same-origin submission attempt, including malformed payloads.
    if (await isSharedRateLimited(pool, req, 'property:enquiry', ENQUIRY_WINDOW_MS, ENQUIRY_MAX_ATTEMPTS)) {
      return res.status(429).json({ error: 'Too many enquiries. Please try again later.' });
    }
    const body = req.body?.enquiry;
    if (!body || typeof body !== 'object' || Array.isArray(body)) return res.status(400).json({ error: 'Enquiry details are required.' });
    if (!hasValidLeadLengths(body as Record<string, unknown>)) return res.status(400).json({ error: 'Enquiry details contain invalid or oversized fields.' });
    const name = safeText(body.name, 120);
    const phone = safeText(body.phone, 20).replace(/[\s()-]/g, '').replace(/^\+91/, '');
    const serviceRequired = safeText(body.serviceRequired, 220);
    const location = safeText(body.location, 240);
    const budget = safeText(body.budget, 80);
    const message = safeText(body.message, 2000);
    if (!name || !/^(?:\+91)?[6-9]\d{9}$/.test(phone) || !serviceRequired || !location) {
      return res.status(400).json({ error: 'Enter a valid name, Indian mobile number, property and location.' });
    }
    try {
      const client = await pool.connect();
      let leadId: string;
      let duplicate = false;
      try {
        await client.query('BEGIN');
        // Serialize same-customer, same-property captures so concurrent taps cannot create duplicate leads.
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`${phone}:${serviceRequired.toLowerCase()}:${location.toLowerCase()}`]);
        const existing = await client.query(
          `SELECT id FROM leads
           WHERE source = 'property_marketplace' AND phone = $1
             AND lower(service_required) = lower($2)
             AND lower(location) = lower($3)
             AND created_at > now() - interval '24 hours'
           ORDER BY created_at DESC LIMIT 1`,
          [phone, serviceRequired, location],
        );
        if (existing.rows[0]) {
          leadId = existing.rows[0].id;
          duplicate = true;
        } else {
          const lead = await client.query(
            `INSERT INTO leads (name, phone, service_required, location, budget, status, source)
             VALUES ($1, $2, $3, $4, $5, 'New', 'property_marketplace')
             RETURNING id`,
            [name, phone, serviceRequired, location, budget],
          );
          leadId = lead.rows[0].id;
          await client.query(
            `INSERT INTO lead_messages (lead_id, sender_type, message)
             VALUES ($1, 'user', $2)`,
            [leadId, message || 'Property enquiry submitted from the public marketplace.'],
          );
        }
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
      return res.status(duplicate ? 200 : 201).json({ success: true, leadId, ...(duplicate ? { duplicate: true } : {}) });
    } catch (error) {
      console.error('Property enquiry capture failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to submit enquiry right now. Please try again.' });
    }
  });

  router.post('/contact-leads', async (req: Request, res: Response) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
    if (await isSharedRateLimited(pool, req, 'public:contact-lead', ENQUIRY_WINDOW_MS, ENQUIRY_MAX_ATTEMPTS)) {
      return res.status(429).json({ error: 'Too many contact submissions. Please try again later.' });
    }

    const body = req.body?.lead;
    if (!body || typeof body !== 'object' || Array.isArray(body)) return res.status(400).json({ error: 'Contact details are required.' });
    if (!hasValidLeadLengths(body as Record<string, unknown>)) return res.status(400).json({ error: 'Contact details contain invalid or oversized fields.' });
    const name = safeText(body.name, 120);
    const phone = safeText(body.phone, 20).replace(/[\s()-]/g, '').replace(/^\+91/, '');
    const serviceRequired = safeText(body.serviceRequired, 220);
    const location = safeText(body.location, 240);
    const budget = safeText(body.budget, 80);
    const message = safeText(body.message, 2000);
    if (!name || !/^[6-9]\d{9}$/.test(phone) || !serviceRequired || !location) {
      return res.status(400).json({ error: 'Enter a valid name, Indian mobile number, service and project location.' });
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      // Serialize rapid repeat submissions for the same contact, service and location.
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
        `contact_form:${phone}:${serviceRequired.toLowerCase()}:${location.toLowerCase()}`,
      ]);
      const existing = await client.query(
        `SELECT id, created_at FROM leads
         WHERE source = 'contact_form' AND phone = $1
           AND lower(service_required) = lower($2)
           AND lower(location) = lower($3)
           AND created_at > now() - interval '10 minutes'
         ORDER BY created_at DESC LIMIT 1`,
        [phone, serviceRequired, location],
      );
      if (existing.rows[0]) {
        await client.query('COMMIT');
        return res.status(200).json({ success: true, leadId: existing.rows[0].id, createdAt: existing.rows[0].created_at, duplicate: true });
      }
      const lead = await client.query(
        `INSERT INTO leads (name, phone, service_required, location, budget, status, source)
         VALUES ($1, $2, $3, $4, $5, 'New', 'contact_form')
         RETURNING id, created_at`,
        [name, phone, serviceRequired, location, budget],
      );
      await client.query(
        `INSERT INTO lead_messages (lead_id, sender_type, message)
         VALUES ($1, 'user', $2)`,
        [lead.rows[0].id, message || 'Contact form enquiry submitted from the public website.'],
      );
      await client.query('COMMIT');
      return res.status(201).json({ success: true, leadId: lead.rows[0].id, createdAt: lead.rows[0].created_at, duplicate: false });
    } catch (error) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      console.error('Contact form lead capture failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to submit enquiry right now. Please try again.' });
    } finally {
      client?.release();
    }
  });

  router.post('/ai-leads', async (req: Request, res: Response) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
    if (await isSharedRateLimited(pool, req, 'public:ai-lead', ENQUIRY_WINDOW_MS, ENQUIRY_MAX_ATTEMPTS)) {
      return res.status(429).json({ error: 'Too many lead submissions. Please try again later.' });
    }

    const body = req.body?.lead;
    if (!body || typeof body !== 'object' || Array.isArray(body)) return res.status(400).json({ error: 'Lead details are required.' });
    if (!hasValidLeadLengths(body as Record<string, unknown>)) return res.status(400).json({ error: 'Lead details contain invalid or oversized fields.' });
    const name = safeText(body.name, 120);
    const phone = safeText(body.phone, 20).replace(/[\s()-]/g, '').replace(/^\+91/, '');
    const serviceRequired = safeText(body.serviceRequired, 220);
    const location = safeText(body.location, 240);
    const budget = safeText(body.budget, 80);
    const message = safeText(body.message, 2000) || 'Lead captured through the KlickKar AI assistant.';
    const chatHistory = Array.isArray(body.chatHistory)
      ? (body.chatHistory as unknown[]).slice(-20).map((entry: unknown) => {
          if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
          const item = entry as Record<string, unknown>;
          const sender = item.sender === 'user' ? 'user' : item.sender === 'bot' ? 'bot' : null;
          const text = safeText(item.message, 2000);
          return sender && text ? { sender, message: text } : null;
        }).filter((entry): entry is { sender: 'user' | 'bot'; message: string } => entry !== null)
      : [];
    if (!name || !/^(?:\+91)?[6-9]\d{9}$/.test(phone) || !serviceRequired || !location) {
      return res.status(400).json({ error: 'Enter a valid name, Indian mobile number, service and location.' });
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      // Serialize concurrent captures for the same phone so simultaneous requests cannot create duplicate leads.
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [phone]);
      const existing = await client.query(
        `SELECT id FROM leads
         WHERE source = 'ai_chat' AND phone = $1 AND created_at > now() - interval '24 hours'
         ORDER BY created_at DESC LIMIT 1`,
        [phone],
      );
      if (existing.rows[0]) {
        await client.query('COMMIT');
        return res.status(200).json({ success: true, leadId: existing.rows[0].id, duplicate: true });
      }
      const lead = await client.query(
        `INSERT INTO leads (name, phone, service_required, location, budget, status, source)
         VALUES ($1, $2, $3, $4, $5, 'New', 'ai_chat') RETURNING id`,
        [name, phone, serviceRequired, location, budget],
      );
      const messagesToSave = chatHistory.length
        ? chatHistory
        : [{ sender: 'user' as const, message }];
      for (const entry of messagesToSave) {
        await client.query(
          `INSERT INTO lead_messages (lead_id, sender_type, message)
           VALUES ($1, $2, $3)`,
          [lead.rows[0].id, entry.sender, entry.message],
        );
      }
      await client.query('COMMIT');
      return res.status(201).json({ success: true, leadId: lead.rows[0].id, duplicate: false });
    } catch (error) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      console.error('AI chat lead capture failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to save AI chat lead right now.' });
    } finally {
      client?.release();
    }
  });

  router.get('/', async (_req: Request, res: Response) => {
    try {
      const result = await pool.query(
        `SELECT ${SELECT_FIELDS} FROM property_listings
         WHERE is_published = true AND availability = $1
         ORDER BY updated_at DESC`,
        [AVAILABILITY],
      );
      return res.json({ properties: result.rows.map(toClient) });
    } catch (error) {
      console.error('Public property read failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to load properties.' });
    }
  });

  router.get('/enquiries/assigned', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  }, requireAuthenticated(pool, 'provider'), async (_req: Request, res: Response) => {
    try {
      // The authenticated session is the only source of the assignee ID.
      // Never accept a provider/user ID from query parameters for this endpoint.
      const result = await pool.query(
        `SELECT l.id, l.name, l.phone, l.service_required, l.location, l.budget,
                l.status, l.source, l.created_at, l.updated_at,
                COALESCE(assignment.created_at, l.updated_at) AS assigned_at,
                assigner.full_name AS assigned_by_name
         FROM leads l
         LEFT JOIN LATERAL (
           SELECT al.actor_user_id, al.created_at
           FROM audit_log al
           WHERE al.entity_type = 'lead'
             AND al.entity_id = l.id::text
             AND al.action = 'property_lead.assigned'
             AND al.metadata->>'assignedTo' = $2
           ORDER BY al.created_at DESC
           LIMIT 1
         ) assignment ON true
         LEFT JOIN user_accounts assigner ON assigner.id = assignment.actor_user_id
         WHERE l.assigned_to = $1
           AND l.source IN ('property_marketplace', 'ai_chat', 'contact_form')
         ORDER BY l.created_at DESC, l.id DESC
         LIMIT 200`,
        [res.locals.authUser.id, res.locals.authUser.id],
      );
      return res.json({ leads: result.rows });
    } catch (error) {
      console.error('Assigned partner leads read failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to load assigned leads.' });
    }
  });

  router.get('/enquiries/admin', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  }, requireAuthenticated(pool, 'admin'), async (req: Request, res: Response) => {
    const requestedLimit = Number(req.query.limit ?? 200);
    const beforeCreatedAt = req.query.beforeCreatedAt;
    const beforeId = req.query.beforeId;
    if (!Number.isInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > 200
      || ((beforeCreatedAt === undefined) !== (beforeId === undefined))
      || (beforeCreatedAt !== undefined && (typeof beforeCreatedAt !== 'string'
        || !validCursorTimestamp(beforeCreatedAt) || typeof beforeId !== 'string'
        || !validUuid(beforeId)))) {
      return res.status(400).json({ error: 'Invalid enquiry page.' });
    }
    try {
      const values: unknown[] = [requestedLimit + 1];
      const cursorClause = beforeCreatedAt !== undefined
        ? (values.push(beforeCreatedAt, beforeId), 'AND (l.created_at, l.id) < ($2::timestamptz, $3)')
        : '';
      const result = await pool.query(
        `SELECT l.id, l.name, l.phone, l.service_required, l.location, l.budget,
                l.status, l.source, l.created_at, l.assigned_to,
                assignee.full_name AS assigned_to_name,
                COALESCE(
                  json_agg(json_build_object(
                    'sender', CASE WHEN lm.sender_type IN ('user', 'admin', 'bot') THEN lm.sender_type ELSE 'user' END,
                    'message', lm.message,
                    'timestamp', lm.created_at
                  ) ORDER BY lm.created_at, lm.id) FILTER (WHERE lm.id IS NOT NULL),
                  '[]'::json
                ) AS chat_history
         FROM leads l
         LEFT JOIN lead_messages lm ON lm.lead_id = l.id
         LEFT JOIN user_accounts assignee ON assignee.id = l.assigned_to AND assignee.role = 'provider'
         WHERE l.source IN ('property_marketplace', 'ai_chat', 'contact_form')
           ${cursorClause}
         GROUP BY l.id, assignee.full_name
         ORDER BY l.created_at DESC, l.id DESC
         LIMIT $1`,
        values,
      );
      const hasMore = result.rows.length > requestedLimit;
      const enquiries = result.rows.slice(0, requestedLimit);
      const lastEnquiry = enquiries[enquiries.length - 1];
      return res.json({
        enquiries,
        hasMore,
        nextCursor: hasMore && lastEnquiry
          ? { createdAt: lastEnquiry.created_at, id: lastEnquiry.id }
          : null,
      });
    } catch (error) {
      console.error('Admin property enquiry read failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to load property enquiries.' });
    }
  });

  router.get('/enquiries/admin/export.csv', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  }, requireAuthenticated(pool, 'admin'), async (req: Request, res: Response) => {
    const source = typeof req.query.source === 'string' ? req.query.source : 'All';
    const status = typeof req.query.status === 'string' ? req.query.status : 'All';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 160) : '';
    const allowedSources = new Set(['All', 'Property For Sale', 'Website Contact Form', 'AI Chat', 'Telegram', 'Other']);
    const allowedStatuses = new Set(['All', 'New', 'Contacted', 'Qualified', 'Converted', 'Closed']);
    if (!allowedSources.has(source) || !allowedStatuses.has(status)) return res.status(400).json({ error: 'Invalid enquiry export filters.' });

    const conditions: string[] = [];
    const values: unknown[] = [];
    if (source === 'Property For Sale') conditions.push(`l.source = 'property_marketplace'`);
    else if (source === 'Website Contact Form') conditions.push(`l.source = 'contact_form'`);
    else if (source === 'AI Chat') conditions.push(`l.source = 'ai_chat'`);
    else if (source === 'Telegram') conditions.push(`l.source = 'telegram'`);
    else if (source === 'Other') conditions.push(`COALESCE(l.source, '') NOT IN ('property_marketplace', 'contact_form', 'ai_chat', 'telegram')`);
    if (status !== 'All') { values.push(status); conditions.push(`l.status = ${values.length}`); }
    if (search) { values.push(`%${search}%`); conditions.push(`(l.name ILIKE ${values.length} OR l.phone ILIKE ${values.length} OR l.service_required ILIKE ${values.length} OR l.location ILIKE ${values.length})`); }

    const csvCell = (value: unknown) => {
      let text = value instanceof Date ? value.toISOString() : String(value ?? '');
      if (/^\s*[-=+@]/.test(text)) text = `'${text}`;
      return `"${text.replace(/"/g, '""')}"`;
    };
    try {
      const result = await pool.query(
        `SELECT l.name, l.phone, l.source, l.service_required, l.location, l.budget, l.status, l.created_at
         FROM leads l ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
         ORDER BY l.created_at DESC, l.id DESC`,
        values,
      );
      const columns = ['Name', 'Phone', 'Enquiry Type', 'Requirement', 'Location', 'Budget', 'Status', 'Created At'];
      const rows = result.rows.map((lead) => [lead.name, lead.phone,
        lead.source === 'property_marketplace' ? 'Property For Sale' : lead.source === 'contact_form' ? 'Website Contact Form' : lead.source === 'ai_chat' ? 'AI Chat' : lead.source || 'Other',
        lead.service_required, lead.location, lead.budget, lead.status, lead.created_at]);
      const csv = [columns, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
      await pool.query(`INSERT INTO audit_log (actor_user_id, action, entity_type, metadata) VALUES ($1, 'lead.exported', 'lead', $2::jsonb)`,
        [res.locals.authUser.id, JSON.stringify({ source, status, searchApplied: Boolean(search), rowCount: rows.length })]);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="klickkar-enquiries-${new Date().toISOString().slice(0, 10)}.csv"`);
      return res.send('\uFEFF' + csv);
    } catch (error) {
      console.error('Admin enquiry export failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to export enquiries.' });
    }
  });
  router.patch('/enquiries/admin/:id/status', requireAuthenticated(pool, 'admin'), async (req: Request, res: Response) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
    if (!validUuid(req.params.id)) return res.status(400).json({ error: 'Invalid lead ID.' });
    // Conversion must create and link a booking through the transactional workflow endpoint.
    const allowedStatuses = new Set(['New', 'Contacted', 'Qualified', 'Closed']);
    const status = safeText(req.body?.status, 20);
    if (!allowedStatuses.has(status)) return res.status(400).json({ error: 'Invalid lead status.' });

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const lead = await client.query(
        `UPDATE leads SET status = $2, updated_at = now()
         WHERE id = $1 AND source IN ('property_marketplace', 'ai_chat', 'contact_form')
         RETURNING id, status`,
        [req.params.id, status],
      );
      if (!lead.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Website or AI chat lead not found.' });
      }
      await client.query(
        `INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, metadata)
         VALUES ($1, 'property_lead.status_changed', 'lead', $2, $3::jsonb)`,
        [res.locals.authUser.id, req.params.id, JSON.stringify({ status })],
      );
      await client.query('COMMIT');
      return res.json({ success: true, status: lead.rows[0].status });
    } catch (error) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      console.error('Lead status update failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to update lead status.' });
    } finally {
      client?.release();
    }
  });

  router.patch('/enquiries/admin/:id/assignee', requireAuthenticated(pool, 'admin'), async (req: Request, res: Response) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
    if (!validUuid(req.params.id)) return res.status(400).json({ error: 'Invalid lead ID.' });
    const assignedTo = req.body?.assignedTo === null || req.body?.assignedTo === '' ? null : req.body?.assignedTo;
    if (assignedTo !== null && (typeof assignedTo !== 'string' || !validUuid(assignedTo))) {
      return res.status(400).json({ error: 'Choose a valid provider account or unassign this lead.' });
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      if (assignedTo) {
        const provider = await client.query(
          `SELECT id FROM user_accounts WHERE id = $1 AND role = 'provider' AND status = 'active' FOR SHARE`,
          [assignedTo],
        );
        if (!provider.rows[0]) {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: 'Only active provider accounts can be assigned to leads.' });
        }
      }
      const lead = await client.query(
        `UPDATE leads SET assigned_to = $2, updated_at = now()
         WHERE id = $1 AND source IN ('property_marketplace', 'ai_chat', 'contact_form')
         RETURNING id, assigned_to`,
        [req.params.id, assignedTo],
      );
      if (!lead.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Website or AI chat lead not found.' });
      }
      await client.query(
        `INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, metadata)
         VALUES ($1, 'property_lead.assigned', 'lead', $2, $3::jsonb)`,
        [res.locals.authUser.id, req.params.id, JSON.stringify({ assignedTo })],
      );
      await client.query('COMMIT');
      return res.json({ success: true, assignedTo: lead.rows[0].assigned_to });
    } catch (error) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      console.error('Lead assignment failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to assign lead right now.' });
    } finally {
      client?.release();
    }
  });

  router.post('/enquiries/admin/:id/notes', requireAuthenticated(pool, 'admin'), async (req: Request, res: Response) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
    if (!validUuid(req.params.id)) return res.status(400).json({ error: 'Invalid lead ID.' });
    const message = safeText(req.body?.message, 2000);
    if (!message) return res.status(400).json({ error: 'Internal note cannot be empty.' });

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const lead = await client.query(
        `UPDATE leads
         SET status = CASE WHEN status = 'New' THEN 'Contacted' ELSE status END,
             updated_at = now()
         WHERE id = $1 AND source IN ('property_marketplace', 'ai_chat', 'contact_form')
         RETURNING id, status`,
        [req.params.id],
      );
      if (!lead.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Website or AI chat lead not found.' });
      }
      const note = await client.query(
        `INSERT INTO lead_messages (lead_id, sender_user_id, sender_type, message)
         VALUES ($1, $2, 'admin', $3)
         RETURNING created_at`,
        [req.params.id, res.locals.authUser.id, message],
      );
      await client.query(
        `INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, metadata)
         VALUES ($1, 'property_lead.note_added', 'lead', $2, $3::jsonb)`,
        [res.locals.authUser.id, req.params.id, JSON.stringify({ status: lead.rows[0].status })],
      );
      await client.query('COMMIT');
      return res.status(201).json({
        success: true,
        status: lead.rows[0].status,
        timestamp: note.rows[0].created_at,
      });
    } catch (error) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      console.error('Lead internal note save failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to save internal note.' });
    } finally {
      client?.release();
    }
  });

  router.get('/admin', requireAuthenticated(pool, 'admin'), async (_req: Request, res: Response) => {
    try {
      const result = await pool.query(`SELECT ${SELECT_FIELDS} FROM property_listings ORDER BY updated_at DESC`);
      return res.json({ properties: result.rows.map(toClient) });
    } catch (error) {
      console.error('Admin property read failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to load property inventory.' });
    }
  });

  router.post('/', (_req: Request, res: Response, next: (error?: unknown) => void) => { res.setHeader('Cache-Control', 'no-store'); next(); }, requireAuthenticated(pool, 'admin'), async (req: Request, res: Response) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
    const property = parseProperty(req.body?.property);
    if (!property) return res.status(400).json({ error: 'Invalid property details. Check category, title, location, price and image URLs.' });
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const result = await client.query(
        `INSERT INTO property_listings
         (title, category, location, plot_area, built_up_area, asking_price, availability,
          image_url, additional_images, description, features, is_sample, is_published, created_by, updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11::jsonb,$12,$13,$14,$14)
         RETURNING ${SELECT_FIELDS}`,
        [property.title, property.category, property.location, property.plotArea, property.builtUpArea,
         property.askingPrice, property.availability, property.imageUrl, JSON.stringify(property.additionalImages),
         property.description, JSON.stringify(property.features), property.isSample, property.isPublished,
         res.locals.authUser.id],
      );
      await client.query(
        `INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, metadata)
         VALUES ($1, 'property.created', 'property_listing', $2, $3::jsonb)`,
        [res.locals.authUser.id, result.rows[0].id, JSON.stringify({ category: property.category, is_published: property.isPublished })],
      );
      await client.query('COMMIT');
      return res.status(201).json({ property: toClient(result.rows[0]) });
    } catch (error) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      console.error('Property create failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to create property.' });
    } finally {
      client?.release();
    }
  });

  router.put('/:id', (_req: Request, res: Response, next: (error?: unknown) => void) => { res.setHeader('Cache-Control', 'no-store'); next(); }, requireAuthenticated(pool, 'admin'), async (req: Request, res: Response) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
    if (!validUuid(req.params.id)) return res.status(400).json({ error: 'Invalid property ID.' });
    const property = parseProperty(req.body?.property);
    if (!property) return res.status(400).json({ error: 'Invalid property details.' });
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const result = await client.query(
        `UPDATE property_listings SET title=$2, category=$3, location=$4, plot_area=$5,
          built_up_area=$6, asking_price=$7, availability=$8, image_url=$9,
          additional_images=$10::jsonb, description=$11, features=$12::jsonb,
          is_sample=$13, is_published=$14, updated_by=$15, updated_at=now()
         WHERE id=$1 RETURNING ${SELECT_FIELDS}`,
        [req.params.id, property.title, property.category, property.location, property.plotArea,
         property.builtUpArea, property.askingPrice, property.availability, property.imageUrl,
         JSON.stringify(property.additionalImages), property.description, JSON.stringify(property.features),
         property.isSample, property.isPublished, res.locals.authUser.id],
      );
      if (!result.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Property not found.' });
      }
      await client.query(
        `INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, metadata)
         VALUES ($1, 'property.updated', 'property_listing', $2, $3::jsonb)`,
        [res.locals.authUser.id, req.params.id, JSON.stringify({ category: property.category, is_published: property.isPublished })],
      );
      await client.query('COMMIT');
      return res.json({ property: toClient(result.rows[0]) });
    } catch (error) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      console.error('Property update failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to update property.' });
    } finally {
      client?.release();
    }
  });

  router.delete('/:id', (_req: Request, res: Response, next: (error?: unknown) => void) => { res.setHeader('Cache-Control', 'no-store'); next(); }, requireAuthenticated(pool, 'admin'), async (req: Request, res: Response) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
    if (!validUuid(req.params.id)) return res.status(400).json({ error: 'Invalid property ID.' });
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const result = await client.query('DELETE FROM property_listings WHERE id=$1 RETURNING id, title', [req.params.id]);
      if (!result.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Property not found.' });
      }
      await client.query(
        `INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, metadata)
         VALUES ($1, 'property.deleted', 'property_listing', $2, $3::jsonb)`,
        [res.locals.authUser.id, req.params.id, JSON.stringify({ title: result.rows[0].title })],
      );
      await client.query('COMMIT');
      return res.json({ success: true });
    } catch (error) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      console.error('Property delete failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to delete property.' });
    } finally {
      client?.release();
    }
  });

  return router;
}
