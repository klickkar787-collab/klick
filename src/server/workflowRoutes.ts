import { randomUUID } from 'node:crypto';
import { Router, Request, Response } from 'express';
import type { Pool, PoolClient } from 'pg';
import { requireAuthenticated } from './authRoutes.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function sameOrigin(req: Request): boolean {
  const origin = req.get('origin');
  const host = req.get('host');
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    const expected = new URL(`${req.protocol}://${host}`);
    return parsed.origin === expected.origin && !parsed.username && !parsed.password
      && parsed.pathname === '/' && !parsed.search && !parsed.hash;
  } catch { return false; }
}

function safeText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export type LeadConversionInput = {
  serviceName: string;
  serviceCategory: string;
};

export function parseLeadConversionInput(value: unknown): LeadConversionInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  if (typeof body.serviceName !== 'string' || body.serviceName.length > 180
    || typeof body.serviceCategory !== 'string' || body.serviceCategory.length > 100) return null;
  const serviceName = safeText(body.serviceName, 180);
  const serviceCategory = safeText(body.serviceCategory, 100);
  if (!serviceName || !serviceCategory) return null;
  return { serviceName, serviceCategory };
}

type LeadRow = {
  id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  service_required: string | null;
  location: string | null;
  budget: string | null;
  status: string;
  linked_booking_id: string | null;
};

async function convertLead(client: PoolClient, leadId: string, input: LeadConversionInput, actorId: string) {
  const leadResult = await client.query<LeadRow>(
    `SELECT id, name, phone, email, service_required, location, budget, status, linked_booking_id
     FROM leads WHERE id = $1 FOR UPDATE`,
    [leadId],
  );
  const lead = leadResult.rows[0];
  if (!lead) return { kind: 'not_found' as const };
  if (lead.status === 'Converted' || lead.linked_booking_id) {
    return { kind: 'already_converted' as const, bookingId: lead.linked_booking_id };
  }

  const name = safeText(lead.name, 160);
  const phone = safeText(lead.phone, 40);
  const location = safeText(lead.location, 240);
  const requiredService = safeText(lead.service_required, 220);
  if (!name || !phone || !location || !requiredService) return { kind: 'incomplete_lead' as const };

  const serviceResult = await client.query<{ id: string; name: string; category: string | null }>(
    `SELECT item->>'id' AS id, item->>'name' AS name, item->>'category' AS category
     FROM site_content content_row
     CROSS JOIN LATERAL jsonb_array_elements(content_row.content->'services') AS item
     WHERE content_row.content_key = 'public_bundle'
       AND content_row.is_public = true
       AND lower(item->>'name') = lower($1)
       AND lower(item->>'category') = lower($2)
     LIMIT 1`,
    [input.serviceName, input.serviceCategory],
  );
  const service = serviceResult.rows[0];
  if (!service) return { kind: 'service_not_found' as const };

  const bookingId = randomUUID();
  const bookingNumber = `KK-BKG-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${randomUUID().slice(0, 8).toUpperCase()}`;
  const description = `Converted from lead ${lead.id}. Service requirement: ${requiredService}.`;
  const metadata = {
    leadId: lead.id,
    serviceCategory: input.serviceCategory,
    serviceId: service.id,
    budgetEstimate: lead.budget || '',
    budgetIsIndicative: true,
    urgency: 'Standard',
  };

  const bookingResult = await client.query(
    `INSERT INTO bookings
      (id, booking_number, service_name, status, location, customer_name,
       customer_email, customer_phone, description, payment_status, source, metadata)
     VALUES ($1, $2, $3, 'Pending', $4, $5, $6, $7, $8, 'Pending', 'lead_conversion', $9::jsonb)
     RETURNING id, booking_number, service_id, service_name, status, location,
       customer_name, customer_email, customer_phone, description, price,
       payment_status, source, metadata, created_at, updated_at`,
    [bookingId, bookingNumber, service.name, location, name, lead.email || null, phone, description, JSON.stringify(metadata)],
  );

  await client.query(
    `UPDATE leads SET status = 'Converted', linked_booking_id = $2, updated_at = now()
     WHERE id = $1`,
    [lead.id, bookingId],
  );
  await client.query(
    `INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, metadata)
     VALUES ($1, 'lead.converted_to_booking', 'lead', $2, $3::jsonb)`,
    [actorId, lead.id, JSON.stringify({ bookingId, bookingNumber, serviceId: service.id })],
  );
  return { kind: 'created' as const, booking: bookingResult.rows[0] };
}

export function createWorkflowRouter(pool: Pool | null): Router {
  const router = Router();
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  if (!pool) {
    router.all('*', (_req, res) => res.status(503).json({ error: 'Workflow service unavailable.' }));
    return router;
  }

  router.post('/leads/:id/convert', requireAuthenticated(pool, 'admin'), async (req: Request, res: Response) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
    if (!UUID.test(req.params.id)) return res.status(400).json({ error: 'Invalid lead ID.' });
    const input = parseLeadConversionInput(req.body);
    if (!input) return res.status(400).json({ error: 'A configured service name and category are required.' });

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const result = await convertLead(client, req.params.id, input, res.locals.authUser.id);
      if (result.kind !== 'created') {
        await client.query('ROLLBACK');
        if (result.kind === 'not_found') return res.status(404).json({ error: 'Lead not found.' });
        if (result.kind === 'already_converted') return res.status(409).json({ error: 'This lead already has a booking. Open the existing booking instead.', bookingId: result.bookingId });
        if (result.kind === 'incomplete_lead') return res.status(400).json({ error: 'Add the lead name, phone, service requirement, and location before conversion.' });
        return res.status(409).json({ error: 'The selected service is not configured in the database. Sync services before converting this lead.' });
      }
      await client.query('COMMIT');
      return res.status(201).json({ booking: result.booking });
    } catch (error) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      console.error('Lead conversion failed:', error instanceof Error ? error.message : 'Unknown error');
      return res.status(503).json({ error: 'Unable to convert lead into a booking. Please retry.' });
    } finally {
      client?.release();
    }
  });

  return router;
}
