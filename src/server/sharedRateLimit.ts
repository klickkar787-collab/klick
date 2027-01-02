import { createHmac } from 'node:crypto';
import type { Request } from 'express';
import type { Pool } from 'pg';

type RateLimitRequest = Pick<Request, 'ip' | 'socket'>;
type FallbackEntry = { count: number; resetAt: number };
const fallbackCounters = new Map<string, FallbackEntry>();
const CLEANUP_EVERY = 100;
let requestsSinceCleanup = 0;

function clientKey(req: RateLimitRequest): string {
  const address = req.ip || req.socket.remoteAddress || 'unknown';
  const secret = process.env.RATE_LIMIT_HASH_SECRET || process.env.DATABASE_URL || 'klickkar-local-rate-limit';
  return createHmac('sha256', secret).update(address).digest('hex');
}

function fallbackIsLimited(req: RateLimitRequest, bucket: string, windowMs: number, maxAttempts: number): boolean {
  const now = Date.now();
  const key = `${bucket}:${clientKey(req)}`;
  const current = fallbackCounters.get(key);
  if (!current || current.resetAt <= now) {
    if (fallbackCounters.size >= 10_000) {
      for (const [entryKey, entry] of fallbackCounters) {
        if (entry.resetAt <= now) fallbackCounters.delete(entryKey);
      }
      if (fallbackCounters.size >= 10_000) return true;
    }
    fallbackCounters.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  current.count += 1;
  return current.count > maxAttempts;
}

/** Atomically consumes one request from a shared PostgreSQL fixed-window bucket. */
export async function isSharedRateLimited(
  pool: Pool | null,
  req: RateLimitRequest,
  bucket: string,
  windowMs: number,
  maxAttempts: number,
): Promise<boolean> {
  // In-memory fallback is only for local/test environments without a configured Pool.
  if (!pool || typeof pool.query !== 'function') {
    return fallbackIsLimited(req, bucket, windowMs, maxAttempts);
  }

  const windowSeconds = Math.max(1, Math.floor(windowMs / 1000));
  try {
    const result = await pool.query<{ hit_count: number }>(
      `WITH active_window AS (
         SELECT to_timestamp(
           floor(extract(epoch FROM clock_timestamp()) / $3) * $3
         ) AS window_started_at
       )
       INSERT INTO rate_limit_counters (
         bucket, client_key_hash, window_started_at, hit_count, expires_at
       )
       SELECT $1, $2, active_window.window_started_at, 1,
              active_window.window_started_at + make_interval(secs => $3)
       FROM active_window
       ON CONFLICT (bucket, client_key_hash, window_started_at)
       DO UPDATE SET hit_count = rate_limit_counters.hit_count + 1
       RETURNING hit_count`,
      [bucket, clientKey(req), windowSeconds],
    );

    requestsSinceCleanup += 1;
    if (requestsSinceCleanup >= CLEANUP_EVERY) {
      requestsSinceCleanup = 0;
      await pool.query(
        `DELETE FROM rate_limit_counters
         WHERE (bucket, client_key_hash, window_started_at) IN (
           SELECT bucket, client_key_hash, window_started_at
           FROM rate_limit_counters
           WHERE expires_at < now()
           ORDER BY expires_at
           LIMIT 500
         )`,
      ).catch(() => undefined);
    }

    const rawCount = result.rows[0]?.hit_count;
    // Missing RETURNING data is an unexpected limiter failure; fail closed.
    if (rawCount === undefined) return true;
    const hitCount = Number(rawCount);
    return !Number.isFinite(hitCount) || hitCount > maxAttempts;
  } catch (error) {
    console.error('Shared rate limiter failed:', error instanceof Error ? error.name : 'UnknownError');
    return true;
  }
}

export async function clearSharedRateLimit(
  pool: Pool | null,
  req: RateLimitRequest,
  bucket: string,
  windowMs: number,
): Promise<void> {
  fallbackCounters.delete(`${bucket}:${clientKey(req)}`);
  if (!pool || typeof pool.query !== 'function') return;
  const windowSeconds = Math.max(1, Math.floor(windowMs / 1000));
  try {
    await pool.query(
      `WITH active_window AS (
         SELECT to_timestamp(
           floor(extract(epoch FROM clock_timestamp()) / $3) * $3
         ) AS window_started_at
       )
       DELETE FROM rate_limit_counters
       USING active_window
       WHERE rate_limit_counters.bucket = $1
         AND rate_limit_counters.client_key_hash = $2
         AND rate_limit_counters.window_started_at = active_window.window_started_at`,
      [bucket, clientKey(req), windowSeconds],
    );
  } catch (error) {
    console.error('Shared rate limiter reset failed:', error instanceof Error ? error.name : 'UnknownError');
  }
}
