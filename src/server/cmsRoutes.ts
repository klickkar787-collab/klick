import { Router, Request, Response, RequestHandler } from 'express';
import type { Pool } from 'pg';
import { requireAuthenticated } from './authRoutes.ts';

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

function isBundle(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const bundle = value as Record<string, unknown>;
  return Array.isArray(bundle.services)
    && Array.isArray(bundle.offers)
    && !!bundle.siteContent
    && typeof bundle.siteContent === 'object'
    && !Array.isArray(bundle.siteContent)
    && Object.keys(bundle).every((key) => ['services', 'offers', 'siteContent'].includes(key));
}

export function createCmsRouter(pool: Pool | null): Router {
  const router = Router();

  router.get('/', async (_req: Request, res: Response) => {
    if (!pool) return res.status(503).json({ error: 'CMS service is temporarily unavailable.' });
    try {
      const result = await pool.query<{ content: Record<string, unknown> }>(
        "SELECT content FROM site_content WHERE content_key = 'public_bundle' AND is_public = true LIMIT 1",
      );
      return res.json({ bundle: result.rows[0]?.content ?? null });
    } catch (error) {
      console.error('Public CMS read failed:', error instanceof Error ? error.message : 'Unknown error');
      return res.status(503).json({ error: 'Unable to load site content.' });
    }
  });

  const adminOnly: RequestHandler = pool
    ? requireAuthenticated(pool, 'admin')
    : (_req, res) => { res.status(503).json({ error: 'CMS service is temporarily unavailable.' }); };

  router.put('/', adminOnly, async (req: Request, res: Response) => {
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
      console.error('Admin CMS write failed:', error instanceof Error ? error.message : 'Unknown error');
      return res.status(503).json({ error: 'Unable to save site content.' });
    }
  });

  return router;
}
