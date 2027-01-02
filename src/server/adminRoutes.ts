import { Router, Request, Response, RequestHandler } from 'express';
import type { Pool } from 'pg';
import { hashPassword } from './authCrypto.ts';
import { requireAuthenticated } from './authRoutes.ts';
import { getRuntimeDatabaseTargetStatus } from './runtimeDatabaseTarget.ts';
import { validatePersistedAppSettings } from './settingsValidation.ts';
import { normalizeIndianMobile } from '../utils/indianMobile.ts';

type DbUser = {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  company_name: string | null;
  role: 'admin' | 'provider' | 'customer';
  status: 'active' | 'pending' | 'suspended' | 'disabled';
  created_at: Date | string;
  last_login_at: Date | string | null;
  partner_type?: 'vendor' | 'technician' | 'field_sales' | null;
};

function toPublicUser(row: DbUser) {
  return {
    id: row.id,
    email: row.email,
    name: row.full_name,
    phone: row.phone || '',
    ...(row.company_name ? { companyName: row.company_name } : {}),
    ...(row.role === 'provider' && ['vendor', 'technician', 'field_sales'].includes(String(row.partner_type))
      ? { partnerType: row.partner_type }
      : {}),
    role: row.role,
    status: row.status === 'active' ? 'Active' : row.status === 'suspended' ? 'Suspended' : row.status === 'disabled' ? 'Disabled' : 'Pending',
    createdAt: new Date(row.created_at).toISOString().slice(0, 10),
    ...(row.last_login_at ? { lastLogin: new Date(row.last_login_at).toISOString() } : {}),
  };
}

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

function validId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
}

export function createAdminRouter(pool: Pool | null): Router {
  const router = Router();
  router.use((_req: Request, res: Response, next: (error?: unknown) => void) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  const adminOnly: RequestHandler = pool
    ? requireAuthenticated(pool, 'admin')
    : (_req, res) => { res.status(503).json({ error: 'Authentication service is temporarily unavailable.' }); };
  router.use(adminOnly);

  // Admin-only diagnostic: verify the app runtime is connected to its intended Neon branch.
  // Never return the branch ID or connection string to the client.
  router.get('/system/database-target', async (_req: Request, res: Response) => {
    if (!pool) return res.status(503).json({ status: 'unavailable' });
    try {
      const target = await getRuntimeDatabaseTargetStatus(
        pool,
        process.env.KLICKKAR_EXPECTED_NEON_BRANCH_ID,
      );
      return res.status(target.connectedToExpectedBranch ? 200 : 503).json({
        status: target.connectedToExpectedBranch ? 'verified' : 'unverified',
        expectedBranchConfigured: target.expectedBranchConfigured,
        connectedToExpectedBranch: target.connectedToExpectedBranch,
      });
    } catch (error) {
      console.error('Admin database target check failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ status: 'unavailable' });
    }
  });

  const companySettingsKey = 'admin.company_settings';

  // Company and banking settings are visible only to authenticated administrators.
  router.get('/settings', async (_req: Request, res: Response) => {
    if (!pool) return res.status(503).json({ error: 'Settings storage is temporarily unavailable.' });
    try {
      const result = await pool.query<{ setting_value: unknown }>(
        `SELECT setting_value FROM app_settings
         WHERE setting_key = $1 AND visibility = 'admin'
         LIMIT 1`,
        [companySettingsKey],
      );
      if (!result.rows[0]) return res.json({ settings: null });
      const settings = validatePersistedAppSettings(result.rows[0].setting_value);
      if (!settings) return res.status(503).json({ error: 'Stored company settings are invalid and require administrator review.' });
      return res.json({ settings });
    } catch (error) {
      console.error('Admin settings load failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to load company settings.' });
    }
  });

  router.put('/settings', async (req: Request, res: Response) => {
    if (!pool) return res.status(503).json({ error: 'Settings storage is temporarily unavailable.' });
    if (!isSameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
    const settings = validatePersistedAppSettings(req.body?.settings);
    if (!settings) return res.status(400).json({ error: 'Company settings contain invalid or oversized fields.' });

    try {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `INSERT INTO app_settings (setting_key, setting_value, visibility, updated_by)
           VALUES ($1, $2::jsonb, 'admin', $3)
           ON CONFLICT (setting_key) DO UPDATE
           SET setting_value = EXCLUDED.setting_value,
               visibility = 'admin',
               updated_by = EXCLUDED.updated_by,
               updated_at = now()`,
          [companySettingsKey, JSON.stringify(settings), res.locals.authUser.id],
        );
        await client.query(
          `INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, metadata)
           VALUES ($1, 'company_settings.updated', 'app_settings', $2, $3)`,
          [res.locals.authUser.id, companySettingsKey, JSON.stringify({ integration_secrets_excluded: true })],
        );
        await client.query('COMMIT');
        return res.json({ settings });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      console.error('Admin settings save failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to save company settings.' });
    }
  });

  router.get('/users', async (_req: Request, res: Response) => {
    if (!pool) return res.status(503).json({ error: 'Authentication service is temporarily unavailable.' });
    try {
      const result = await pool.query<DbUser>(
        `SELECT u.id, u.email, u.full_name, u.phone, u.company_name, u.role, u.status, u.created_at, u.last_login_at,
                (SELECT sp.profile->>'partnerType' FROM service_providers sp WHERE sp.user_id = u.id LIMIT 1) AS partner_type
         FROM user_accounts u
         ORDER BY u.created_at DESC`,
      );
      return res.json({ users: result.rows.map(toPublicUser) });
    } catch (error) {
      console.error('Admin user list failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to load user accounts.' });
    }
  });

  router.post('/users', async (req: Request, res: Response) => {
    if (!pool) return res.status(503).json({ error: 'Authentication service is temporarily unavailable.' });
    if (!isSameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
    const body = req.body;
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const submittedPhone = typeof body?.phone === 'string' ? body.phone.trim() : '';
    // The admin form keeps a bare +91 prefix as its empty optional-field placeholder.
    const phone = submittedPhone === '+91' ? '' : submittedPhone;
    const companyName = typeof body?.companyName === 'string' ? body.companyName.trim() : null;
    const role = body?.role === 'provider' || body?.role === 'customer' ? body.role : null;
    const partnerType = body?.partnerType === undefined && role === 'provider' ? 'vendor' : body?.partnerType;
    const allowedPartnerTypes = new Set(['vendor', 'technician', 'field_sales']);

    if (!name || name.length > 160 || !email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || phone.length > 40 || (companyName !== null && companyName.length > 160) || !role
      || (role === 'provider' && !allowedPartnerTypes.has(partnerType))
      || (role === 'customer' && partnerType !== undefined && partnerType !== null)) {
      return res.status(400).json({ error: 'Enter a valid name, email, and account role.' });
    }
    if (phone && !normalizeIndianMobile(phone)) {
      return res.status(400).json({ error: 'Enter a valid Indian mobile number or leave the phone field blank.' });
    }
    if (password.length < 12 || password.length > 256) {
      return res.status(400).json({ error: 'Password must be between 12 and 256 characters.' });
    }

    try {
      const passwordHash = await hashPassword(password);
      const client = await pool.connect();
      let createdUser: DbUser | undefined;
      try {
        await client.query('BEGIN');
        const result = await client.query<DbUser>(
          `INSERT INTO user_accounts (email, email_normalized, full_name, phone, company_name, role, status, password_hash)
           VALUES ($1, $1, $2, $3, $4, $5, 'active', $6)
           ON CONFLICT (email_normalized) DO NOTHING
           RETURNING id, email, full_name, phone, company_name, role, status, created_at, last_login_at`,
          [email, name, phone || null, companyName, role, passwordHash],
        );
        createdUser = result.rows[0];
        if (!createdUser) {
          await client.query('ROLLBACK');
          return res.status(409).json({ error: 'An account with this email already exists.' });
        }
        if (role === 'provider') {
          createdUser.partner_type = partnerType as 'vendor' | 'technician' | 'field_sales';
          await client.query(
            `INSERT INTO service_providers (user_id, display_name, phone, email, status, profile)
             VALUES ($1,$2,$3,$4,'active',$5::jsonb)
             ON CONFLICT (user_id) DO UPDATE
             SET display_name=EXCLUDED.display_name, phone=EXCLUDED.phone, email=EXCLUDED.email,
                 profile=service_providers.profile || EXCLUDED.profile,
                 status='active', updated_at=now()`,
            [createdUser.id, name, phone || null, email, JSON.stringify({ partnerType })],
          );
        }
        await client.query(
          `INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, metadata)
           VALUES ($1, 'user.created', 'user', $2, $3)`,
          [res.locals.authUser.id, createdUser.id, JSON.stringify({ role, ...(role === 'provider' ? { partnerType } : {}) })],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
      return res.status(201).json({ user: toPublicUser(createdUser) });
    } catch (error) {
      console.error('Admin user creation failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to create user account.' });
    }
  });

  router.patch('/users/:id/partner-type', async (req: Request, res: Response) => {
    if (!pool) return res.status(503).json({ error: 'Authentication service is temporarily unavailable.' });
    if (!isSameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
    const id = req.params.id;
    const partnerType = req.body?.partnerType;
    const allowedPartnerTypes = new Set(['vendor', 'technician', 'field_sales']);
    if (!validId(id) || !allowedPartnerTypes.has(partnerType)) {
      return res.status(400).json({ error: 'Choose a valid KlickKar Partner type.' });
    }

    const client = await pool.connect().catch((error) => {
      console.error('Partner type update connection failed:', error instanceof Error ? error.name : 'UnknownError');
      return null;
    });
    if (!client) return res.status(503).json({ error: 'Unable to update Partner type.' });
    try {
      await client.query('BEGIN');
      const updated = await client.query(
        `UPDATE service_providers sp
         SET profile = COALESCE(sp.profile, '{}'::jsonb) || jsonb_build_object('partnerType', $2),
             updated_at = now()
         WHERE sp.user_id = $1
           AND EXISTS (SELECT 1 FROM user_accounts u WHERE u.id = $1 AND u.role = 'provider')
         RETURNING sp.user_id`,
        [id, partnerType],
      );
      if (!updated.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'KlickKar Partner account or profile not found.' });
      }
      await client.query(
        `INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, metadata)
         VALUES ($1, 'partner.type_changed', 'user', $2, $3::jsonb)`,
        [res.locals.authUser.id, id, JSON.stringify({ partnerType })],
      );
      const result = await client.query<DbUser>(
        `SELECT u.id, u.email, u.full_name, u.phone, u.company_name, u.role, u.status, u.created_at, u.last_login_at,
                $2::text AS partner_type
         FROM user_accounts u
         WHERE u.id = $1 AND u.role = 'provider'
         LIMIT 1`,
        [id, partnerType],
      );
      await client.query('COMMIT');
      return res.json({ user: toPublicUser(result.rows[0]) });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      console.error('Partner type update failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to update KlickKar Partner type.' });
    } finally {
      client.release();
    }
  });

  router.patch('/users/:id/status', async (req: Request, res: Response) => {
    if (!pool) return res.status(503).json({ error: 'Authentication service is temporarily unavailable.' });
    if (!isSameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
    const id = req.params.id;
    const statusMap: Record<string, DbUser['status']> = { Active: 'active', Pending: 'pending', Suspended: 'suspended', Disabled: 'disabled' };
    const status = statusMap[String(req.body?.status || '')];
    if (!validId(id) || !status) return res.status(400).json({ error: 'Invalid user or account status.' });
    if (res.locals.authUser?.id === id && status !== 'active') {
      return res.status(400).json({ error: 'You cannot suspend or disable your own active admin session.' });
    }
    try {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        if (status !== 'active') {
          // Lock active admin rows so concurrent status changes cannot disable the final administrator.
          const activeAdmins = await client.query<{ id: string }>(
            `SELECT id FROM user_accounts
             WHERE role = 'admin' AND status = 'active'
             ORDER BY id FOR UPDATE`,
          );
          if (activeAdmins.rows.length <= 1 && activeAdmins.rows[0]?.id === id) {
            await client.query('ROLLBACK');
            return res.status(409).json({ error: 'The last active administrator cannot be suspended or disabled.' });
          }
        }
        const result = await client.query<DbUser>(
          `UPDATE user_accounts SET status = $2, updated_at = now()
           WHERE id = $1
           RETURNING id, email, full_name, phone, company_name, role, status, created_at, last_login_at,
             (SELECT sp.profile->>'partnerType' FROM service_providers sp WHERE sp.user_id = user_accounts.id LIMIT 1) AS partner_type`,
          [id, status],
        );
        if (!result.rows[0]) {
          await client.query('ROLLBACK');
          return res.status(404).json({ error: 'User account not found.' });
        }
        if (status !== 'active') {
          await client.query('UPDATE user_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [id]);
        }
        if (result.rows[0].role === 'provider') {
          await client.query(
            `UPDATE service_providers SET status=$2,updated_at=now() WHERE user_id=$1`,
            [id, status === 'active' ? 'active' : 'inactive'],
          );
        }
        await client.query(
          `INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, metadata)
           VALUES ($1, 'user.status_changed', 'user', $2, $3)`,
          [res.locals.authUser.id, id, JSON.stringify({ status })],
        );
        await client.query('COMMIT');
        return res.json({ user: toPublicUser(result.rows[0]) });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      console.error('Admin user status update failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to update account status.' });
    }
  });

  router.patch('/users/:id/password', async (req: Request, res: Response) => {
    if (!pool) return res.status(503).json({ error: 'Authentication service is temporarily unavailable.' });
    if (!isSameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
    const id = req.params.id;
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!validId(id) || password.length < 12 || password.length > 256) {
      return res.status(400).json({ error: 'Invalid user or password. Password must be 12 to 256 characters.' });
    }
    try {
      const passwordHash = await hashPassword(password);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await client.query('UPDATE user_accounts SET password_hash = $2, password_changed_at = now(), updated_at = now() WHERE id = $1', [id, passwordHash]);
        if (!result.rowCount) {
          await client.query('ROLLBACK');
          return res.status(404).json({ error: 'User account not found.' });
        }
        await client.query('UPDATE user_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [id]);
        await client.query(
          `INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, metadata)
           VALUES ($1, 'user.password_reset', 'user', $2, $3)`,
          [res.locals.authUser.id, id, JSON.stringify({ sessions_revoked: true })],
        );
        await client.query('COMMIT');
        return res.status(204).end();
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      console.error('Admin password reset failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to reset account password.' });
    }
  });

  router.delete('/users/:id', async (req: Request, res: Response) => {
    if (!pool) return res.status(503).json({ error: 'Authentication service is temporarily unavailable.' });
    if (!isSameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
    const id = req.params.id;
    if (!validId(id) || res.locals.authUser?.id === id) {
      return res.status(400).json({ error: 'Invalid user or self-deletion is not allowed.' });
    }
    try {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        // Keep the last-active-admin invariant consistent across both disable endpoints.
        const activeAdmins = await client.query<{ id: string }>(
          `SELECT id FROM user_accounts
           WHERE role = 'admin' AND status = 'active'
           ORDER BY id FOR UPDATE`,
        );
        if (activeAdmins.rows.length <= 1 && activeAdmins.rows[0]?.id === id) {
          await client.query('ROLLBACK');
          return res.status(409).json({ error: 'The last active administrator cannot be disabled.' });
        }
        const result = await client.query<{ role: DbUser['role'] }>(
          "UPDATE user_accounts SET status = 'disabled', updated_at = now() WHERE id = $1 RETURNING role",
          [id],
        );
        if (!result.rowCount) {
          await client.query('ROLLBACK');
          return res.status(404).json({ error: 'User account not found.' });
        }
        await client.query('UPDATE user_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [id]);
        if (result.rows[0]?.role === 'provider') {
          await client.query(
            "UPDATE service_providers SET status = 'inactive', updated_at = now() WHERE user_id = $1",
            [id],
          );
        }
        await client.query(
          `INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, metadata)
           VALUES ($1, 'user.disabled', 'user', $2, $3)`,
          [res.locals.authUser.id, id, JSON.stringify({ sessions_revoked: true })],
        );
        await client.query('COMMIT');
        return res.status(204).end();
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      console.error('Admin user disable failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to disable user account.' });
    }
  });

  return router;
}
