import { randomBytes } from 'node:crypto';
import express, { Router, Request, Response, NextFunction } from 'express';
import type { Pool, PoolClient } from 'pg';
import { createSessionToken, hashPassword, hashSessionToken, verifyPassword } from './authCrypto.ts';
import { clearSharedRateLimit, isSharedRateLimited } from './sharedRateLimit.ts';
import { normalizeIndianMobile } from '../utils/indianMobile.ts';
import {
  PROFILE_AVATAR_CONTENT_TYPES,
  PROFILE_AVATAR_MAX_BYTES,
  profileAvatarStorage,
  type ProfileAvatarStorage,
} from './profileAvatarStorage.ts';

export const SESSION_COOKIE_NAME = process.env.NODE_ENV === 'production'
  ? '__Host-klickkar_session'
  : 'klickkar_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

type UserRow = {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  company_name: string | null;
  avatar_preset?: string | null;
  role: 'admin' | 'provider' | 'customer';
  status: string;
  password_hash: string;
  created_at: Date | string;
  last_login_at: Date | string | null;
};

type SessionUserRow = Omit<UserRow, 'password_hash'>;

type PublicUser = {
  id: string;
  email: string;
  name: string;
  phone: string;
  companyName?: string;
  avatarPreset: 'male' | 'female' | 'neutral';
  avatarUrl?: string;
  role: UserRow['role'];
  status: 'Active' | 'Suspended' | 'Pending' | 'Disabled';
  createdAt: string;
  lastLogin?: string;
};

const VALID_AVATAR_PRESETS = new Set(['male', 'female', 'neutral']);

const dummyPasswordHash = hashPassword(randomBytes(32).toString('hex'));

function toPublicUser(row: SessionUserRow): PublicUser {
  const status: PublicUser['status'] =
    row.status === 'active' ? 'Active' : row.status === 'suspended' ? 'Suspended' : row.status === 'disabled' ? 'Disabled' : 'Pending';
  return {
    id: row.id,
    email: row.email,
    name: row.full_name,
    phone: row.phone || '',
    ...(row.company_name ? { companyName: row.company_name } : {}),
    avatarPreset: VALID_AVATAR_PRESETS.has(row.avatar_preset || '') ? row.avatar_preset as PublicUser['avatarPreset'] : 'neutral',
    ...(row.role !== 'admin' ? { avatarUrl: '/api/auth/profile/avatar' } : {}),
    role: row.role,
    status,
    createdAt: new Date(row.created_at).toISOString().slice(0, 10),
    ...(row.last_login_at ? { lastLogin: new Date(row.last_login_at).toISOString() } : {}),
  };
}

function getCookie(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

function setSessionCookie(res: Response, token: string): void {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secure}`,
  );
}

function clearSessionCookie(res: Response): void {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`,
  );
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

function requireDatabase(res: Response, pool: Pool | null): pool is Pool {
  if (!pool) {
    res.status(503).json({ error: 'Authentication service is temporarily unavailable.' });
    return false;
  }
  return true;
}

export function createAuthRouter(
  pool: Pool | null,
  avatarStorage: ProfileAvatarStorage = profileAvatarStorage,
): Router {
  const router = Router();
  router.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.get('/profile/avatar', (req: Request, res: Response, next: NextFunction) => {
    if (!pool) return res.status(503).json({ error: 'Authentication service is temporarily unavailable.' });
    return requireAuthenticated(pool)(req, res, next);
  }, async (_req: Request, res: Response) => {
    const user = res.locals.authUser as PublicUser | undefined;
    if (!user || (user.role !== 'customer' && user.role !== 'provider')) {
      return res.status(403).json({ error: 'Profile photos are available for customer and provider accounts only.' });
    }
    try {
      const image = await avatarStorage.get(user.id);
      if (!image) {
        return res.redirect(302, `/assets/avatars/${user.avatarPreset}.svg`);
      }
      res.setHeader('Content-Type', image.contentType);
      res.setHeader('Content-Length', String(image.bytes.length));
      res.setHeader('Content-Disposition', 'inline; filename="profile-photo"');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      return res.status(200).send(image.bytes);
    } catch (error) {
      console.error('Profile avatar read failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Profile photo is temporarily unavailable.' });
    }
  });

  router.put('/profile/avatar', (req: Request, res: Response, next: NextFunction) => {
    if (!isSameOrigin(req)) {
      return res.status(403).json({ error: 'Request origin could not be verified.' });
    }
    if (!pool) return res.status(503).json({ error: 'Authentication service is temporarily unavailable.' });
    return requireAuthenticated(pool)(req, res, next);
  }, async (req: Request, res: Response, next: NextFunction) => {
    const user = res.locals.authUser as PublicUser | undefined;
    if (!user || (user.role !== 'customer' && user.role !== 'provider')) {
      return res.status(403).json({ error: 'Profile photo uploads are available for customer and provider accounts only.' });
    }
    const contentType = (req.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!PROFILE_AVATAR_CONTENT_TYPES.has(contentType)) {
      return res.status(415).json({ error: 'Choose a JPG, PNG, or WebP image.' });
    }
    if (await isSharedRateLimited(pool!, req, 'auth:profile-avatar', 60 * 60 * 1000, 8)) {
      return res.status(429).json({ error: 'Too many profile photo uploads. Please try again later.' });
    }
    const parser = express.raw({ type: () => true, limit: PROFILE_AVATAR_MAX_BYTES });
    return parser(req, res, next);
  }, async (req: Request, res: Response) => {
    const user = res.locals.authUser as PublicUser;
    const contentType = (req.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);

    if (bytes.length === 0) {
      return res.status(400).json({ error: 'Choose an image file to upload.' });
    }
    if (bytes.length > PROFILE_AVATAR_MAX_BYTES) {
      return res.status(413).json({ error: 'Profile photos must be 5 MB or smaller.' });
    }

    const isJpeg = contentType === 'image/jpeg'
      && bytes.length >= 3
      && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const isPng = contentType === 'image/png'
      && bytes.length >= 8
      && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const isWebp = contentType === 'image/webp'
      && bytes.length >= 12
      && bytes.toString('ascii', 0, 4) === 'RIFF'
      && bytes.toString('ascii', 8, 12) === 'WEBP';
    if (!isJpeg && !isPng && !isWebp) {
      return res.status(400).json({ error: 'The selected file does not match a supported image format.' });
    }

    try {
      await avatarStorage.put(user.id, contentType, bytes);
      return res.status(200).json({ success: true });
    } catch (error) {
      console.error('Profile avatar upload failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Profile photo upload is temporarily unavailable. Please try again later.' });
    }
  });

  router.post('/login', async (req: Request, res: Response) => {
    if (!isSameOrigin(req)) {
      return res.status(403).json({ error: 'Request origin could not be verified.' });
    }
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ error: 'A JSON object is required.' });
    }

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const validRoles = new Set(['admin', 'provider', 'customer']);
    if (body.requiredRole !== undefined && body.requiredRole !== null
      && (typeof body.requiredRole !== 'string' || !validRoles.has(body.requiredRole))) {
      return res.status(400).json({ error: 'Invalid account type.' });
    }
    const requiredRole = typeof body.requiredRole === 'string' ? body.requiredRole as UserRow['role'] : null;
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Enter a valid email address.' });
    }
    if (password.length < 12 || password.length > 256) {
      return res.status(400).json({ error: 'Password must be between 12 and 256 characters.' });
    }

    if (await isSharedRateLimited(pool, req, 'auth:login', 15 * 60 * 1000, 10)) {
      return res.status(429).json({ error: 'Too many login attempts. Please try again later.' });
    }
    if (!requireDatabase(res, pool)) return;

    try {
      const result = await pool.query<UserRow>(
        `SELECT id, email, full_name, phone, company_name,
                to_jsonb(user_accounts)->>'avatar_preset' AS avatar_preset, role, status,
                password_hash, created_at, last_login_at
         FROM user_accounts
         WHERE email_normalized = $1
         LIMIT 1`,
        [email],
      );
      const user = result.rows[0];
      const storedHash = user?.password_hash || await dummyPasswordHash;
      const passwordValid = await verifyPassword(password, storedHash);

      if (!user || !passwordValid) {
        return res.status(401).json({ error: 'Invalid email address or password.' });
      }
      if (requiredRole && user.role !== requiredRole) {
        return res.status(403).json({ error: 'These credentials do not match the selected account type.' });
      }
      if (user.status !== 'active') {
        return res.status(403).json({ error: 'This account is not active. Please contact the administrator.' });
      }

      const token = createSessionToken();
      const tokenHash = hashSessionToken(token);
      const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
      const ipAddress = req.ip || req.socket.remoteAddress || null;
      const userAgent = (req.get('user-agent') || '').slice(0, 500) || null;

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        // Serialize login with account suspension and password-reset transactions.
        const lockedAccount = await client.query<{ status: string; password_hash: string }>(
          'SELECT status, password_hash FROM user_accounts WHERE id = $1 FOR UPDATE',
          [user.id],
        );
        const currentAccount = lockedAccount.rows[0];
        if (!currentAccount || currentAccount.status !== 'active') {
          await client.query('ROLLBACK');
          return res.status(403).json({ error: 'This account is not active. Please contact the administrator.' });
        }
        if (currentAccount.password_hash !== user.password_hash) {
          await client.query('ROLLBACK');
          return res.status(401).json({ error: 'Invalid email address or password.' });
        }
        await client.query(
          `INSERT INTO user_sessions (user_id, token_hash, expires_at, ip_address, user_agent)
           VALUES ($1, $2, $3, $4, $5)`,
          [user.id, tokenHash, expiresAt, ipAddress, userAgent],
        );
        await client.query(
          'UPDATE user_accounts SET last_login_at = now(), updated_at = now() WHERE id = $1',
          [user.id],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }

      await clearSharedRateLimit(pool, req, 'auth:login', 15 * 60 * 1000);
      setSessionCookie(res, token);
      return res.json({
        user: toPublicUser({ ...user, last_login_at: new Date() }),
      });
    } catch (error) {
      console.error('Authentication login failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Authentication service is temporarily unavailable.' });
    }
  });


  router.post('/register', async (req: Request, res: Response) => {
    if (!isSameOrigin(req)) {
      return res.status(403).json({ error: 'Request origin could not be verified.' });
    }
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ error: 'A JSON object is required.' });
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const companyName = typeof body.companyName === 'string' ? body.companyName.trim() : null;
    const password = typeof body.password === 'string' ? body.password : '';

    if (!name || name.length > 160 || !phone || phone.length > 40 || !normalizeIndianMobile(phone) || (companyName !== null && companyName.length > 160) || !email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Enter your name, a valid email, and phone number.' });
    }
    if (password.length < 12 || password.length > 256) {
      return res.status(400).json({ error: 'Password must be between 12 and 256 characters.' });
    }
    if (await isSharedRateLimited(pool, req, 'auth:registration', 60 * 60 * 1000, 5)) {
      return res.status(429).json({ error: 'Too many registration attempts. Please try again in about an hour.' });
    }
    if (!requireDatabase(res, pool)) return;

    let client: PoolClient | null = null;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const passwordHash = await hashPassword(password);
      const result = await client.query<UserRow>(
        `INSERT INTO user_accounts (email, email_normalized, full_name, phone, company_name, role, status, password_hash)
         VALUES ($1, $2, $3, $4, $5, 'customer', 'active', $6)
         ON CONFLICT (email_normalized) DO NOTHING
         RETURNING id, email, full_name, phone, company_name,
                   to_jsonb(user_accounts)->>'avatar_preset' AS avatar_preset, role, status, password_hash, created_at, last_login_at`,
        [email, email, name, phone, companyName, passwordHash],
      );
      const user = result.rows[0];
      if (!user) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'An account with this email already exists. Please log in.' });
      }

      const token = createSessionToken();
      await client.query(
        'INSERT INTO user_sessions (user_id, token_hash, expires_at, ip_address, user_agent) VALUES ($1, $2, $3, $4, $5)',
        [user.id, hashSessionToken(token), new Date(Date.now() + SESSION_TTL_MS), req.ip || req.socket.remoteAddress || null, (req.get('user-agent') || '').slice(0, 500) || null],
      );
      await client.query(
        `INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, metadata)
         VALUES (NULL, 'customer.registered', 'user', $1, $2)`,
        [user.id, JSON.stringify({ role: 'customer' })],
      );
      await client.query('COMMIT');
      setSessionCookie(res, token);
      return res.status(201).json({ user: toPublicUser(user) });
    } catch (error) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      console.error('Authentication registration failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Account registration is temporarily unavailable.' });
    } finally {
      client?.release();
    }
  });

  router.get('/me', async (req: Request, res: Response) => {
    if (!requireDatabase(res, pool)) return;
    const token = getCookie(req, SESSION_COOKIE_NAME);
    if (!token) return res.status(401).json({ error: 'Not authenticated.' });

    try {
      const result = await pool.query<SessionUserRow>(
        `SELECT u.id, u.email, u.full_name, u.phone, u.company_name,
                to_jsonb(u)->>'avatar_preset' AS avatar_preset, u.role, u.status,
                u.created_at, u.last_login_at
         FROM user_sessions s
         JOIN user_accounts u ON u.id = s.user_id
         WHERE s.token_hash = $1
           AND s.revoked_at IS NULL
           AND s.expires_at > now()
         LIMIT 1`,
        [hashSessionToken(token)],
      );
      const user = result.rows[0];
      if (!user || user.status !== 'active') {
        clearSessionCookie(res);
        return res.status(401).json({ error: 'Not authenticated.' });
      }
      return res.json({ user: toPublicUser(user) });
    } catch (error) {
      console.error('Authentication session lookup failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Authentication service is temporarily unavailable.' });
    }
  });

  router.patch('/profile', async (req: Request, res: Response) => {
    if (!isSameOrigin(req)) {
      return res.status(403).json({ error: 'Request origin could not be verified.' });
    }
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ error: 'A JSON object is required.' });
    }
    const allowedKeys = new Set(['name', 'phone', 'companyName', 'avatarPreset']);
    if (Object.keys(body).some((key) => !allowedKeys.has(key)) || Object.keys(body).length === 0) {
      return res.status(400).json({ error: 'Only name, phone, company name, and avatar preset can be updated.' });
    }
    const hasName = Object.prototype.hasOwnProperty.call(body, 'name');
    const hasPhone = Object.prototype.hasOwnProperty.call(body, 'phone');
    const hasCompanyName = Object.prototype.hasOwnProperty.call(body, 'companyName');
    const hasAvatarPreset = Object.prototype.hasOwnProperty.call(body, 'avatarPreset');
    if ((hasName && typeof body.name !== 'string')
      || (hasPhone && typeof body.phone !== 'string')
      || (hasCompanyName && body.companyName !== null && typeof body.companyName !== 'string')
      || (hasAvatarPreset && typeof body.avatarPreset !== 'string')) {
      return res.status(400).json({ error: 'Profile fields must use valid text values.' });
    }
    if (hasAvatarPreset && !VALID_AVATAR_PRESETS.has(body.avatarPreset as string)) {
      return res.status(400).json({ error: 'Choose one of the available avatar styles.' });
    }
    const name = hasName ? (body.name as string).trim() : undefined;
    const phone = hasPhone ? (body.phone as string).trim() : undefined;
    const companyName = body.companyName === null ? null
      : hasCompanyName ? (body.companyName as string).trim() : undefined;
    if ((name !== undefined && (!name || name.length > 160))
      || (phone !== undefined && (!phone || phone.length > 40 || !normalizeIndianMobile(phone)))
      || (companyName !== undefined && companyName !== null && companyName.length > 160)) {
      return res.status(400).json({ error: 'Enter a valid name, Indian mobile number, and company name.' });
    }
    if (await isSharedRateLimited(pool, req, 'auth:profile', 15 * 60 * 1000, 20)) {
      return res.status(429).json({ error: 'Too many profile updates. Please try again later.' });
    }
    if (!requireDatabase(res, pool)) return;
    const token = getCookie(req, SESSION_COOKIE_NAME);
    if (!token) return res.status(401).json({ error: 'Authentication required.' });

    let client: PoolClient | null = null;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const session = await client.query<SessionUserRow>(
        `SELECT u.id, u.email, u.full_name, u.phone, u.company_name,
                to_jsonb(u)->>'avatar_preset' AS avatar_preset, u.role, u.status,
                u.created_at, u.last_login_at
         FROM user_sessions s
         JOIN user_accounts u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()
         FOR UPDATE OF u`,
        [hashSessionToken(token)],
      );
      const user = session.rows[0];
      if (!user || user.status !== 'active') {
        await client.query('ROLLBACK');
        return res.status(401).json({ error: 'Authentication required.' });
      }
      if (user.role === 'admin') {
        await client.query('ROLLBACK');
        return res.status(403).json({ error: 'Profile self-service is available for customer and provider accounts only.' });
      }
      if (hasAvatarPreset) {
        const avatarColumn = await client.query<{ available: boolean }>(
          `SELECT EXISTS (
             SELECT 1 FROM information_schema.columns
             WHERE table_schema = current_schema()
               AND table_name = 'user_accounts'
               AND column_name = 'avatar_preset'
           ) AS available`,
        );
        if (!avatarColumn.rows[0]?.available) {
          await client.query('ROLLBACK');
          return res.status(503).json({ error: 'Avatar selection is waiting for the approved profile database migration.' });
        }
      }
      const updated = hasAvatarPreset
        ? await client.query<SessionUserRow>(
          `UPDATE user_accounts
           SET full_name = $2, phone = $3, company_name = $4, avatar_preset = $5, updated_at = now()
           WHERE id = $1
           RETURNING id, email, full_name, phone, company_name,
                     to_jsonb(user_accounts)->>'avatar_preset' AS avatar_preset,
                     role, status, created_at, last_login_at`,
          [
            user.id,
            name === undefined ? user.full_name : name,
            phone === undefined ? user.phone : phone,
            companyName === undefined ? user.company_name : companyName,
            body.avatarPreset,
          ],
        )
        : await client.query<SessionUserRow>(
          `UPDATE user_accounts
           SET full_name = $2, phone = $3, company_name = $4, updated_at = now()
           WHERE id = $1
           RETURNING id, email, full_name, phone, company_name,
                     to_jsonb(user_accounts)->>'avatar_preset' AS avatar_preset,
                     role, status, created_at, last_login_at`,
          [
            user.id,
            name === undefined ? user.full_name : name,
            phone === undefined ? user.phone : phone,
            companyName === undefined ? user.company_name : companyName,
          ],
        );
      await client.query(
        `INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, metadata)
         VALUES ($1, 'account.profile.updated', 'user', $1::text, $2)`,
        [user.id, JSON.stringify({ fields: Object.keys(body).sort() })],
      );
      await client.query('COMMIT');
      return res.json({ user: toPublicUser(updated.rows[0]) });
    } catch (error) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      console.error('Profile update failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Profile update is temporarily unavailable.' });
    } finally {
      client?.release();
    }
  });

  router.post('/logout', async (req: Request, res: Response) => {
    if (!isSameOrigin(req)) {
      return res.status(403).json({ error: 'Request origin could not be verified.' });
    }
    if (!requireDatabase(res, pool)) return;
    const token = getCookie(req, SESSION_COOKIE_NAME);
    if (token) {
      try {
        await pool.query(
          'UPDATE user_sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL',
          [hashSessionToken(token)],
        );
      } catch (error) {
        console.error('Authentication logout failed:', error instanceof Error ? error.name : 'UnknownError');
        return res.status(503).json({ error: 'Could not end the session. Please try again.' });
      }
    }
    clearSessionCookie(res);
    return res.status(204).end();
  });

  return router;
}

export function requireAuthenticated(pool: Pool, allowedRoles?: UserRow['role']) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const token = getCookie(req, SESSION_COOKIE_NAME);
    if (!token) return res.status(401).json({ error: 'Authentication required.' });

    try {
      const result = await pool.query<SessionUserRow>(
        `SELECT u.id, u.email, u.full_name, u.phone, u.company_name,
                to_jsonb(u)->>'avatar_preset' AS avatar_preset, u.role, u.status,
                u.created_at, u.last_login_at
         FROM user_sessions s
         JOIN user_accounts u ON u.id = s.user_id
         WHERE s.token_hash = $1
           AND s.revoked_at IS NULL
           AND s.expires_at > now()
         LIMIT 1`,
        [hashSessionToken(token)],
      );
      const user = result.rows[0];
      if (!user || user.status !== 'active') return res.status(401).json({ error: 'Authentication required.' });
      if (allowedRoles && user.role !== allowedRoles) return res.status(403).json({ error: 'Insufficient permissions.' });
      res.locals.authUser = toPublicUser(user);
      return next();
    } catch (error) {
      console.error('Authentication middleware failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Authentication service is temporarily unavailable.' });
    }
  };
}
