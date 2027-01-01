import assert from 'node:assert/strict';
import test from 'node:test';
import type { Pool } from 'pg';
import { clearSharedRateLimit, isSharedRateLimited } from '../src/server/sharedRateLimit.ts';

function requestFor(ip: string) {
  return { ip, socket: { remoteAddress: ip } } as never;
}

function createCounterPool() {
  const counts = new Map<string, number>();
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      if (!sql.includes('INSERT INTO rate_limit_counters')) return { rows: [], rowCount: 0 };
      const key = `${values?.[0]}:${values?.[1]}:${values?.[2]}`;
      const count = (counts.get(key) || 0) + 1;
      counts.set(key, count);
      return { rows: [{ hit_count: count }], rowCount: 1 };
    },
  } as unknown as Pool;
  return { pool, counts };
}

test('shared login bucket allows ten attempts and blocks the eleventh', async () => {
  const { pool } = createCounterPool();
  const request = requestFor('203.0.113.10');
  for (let attempt = 0; attempt < 10; attempt += 1) {
    assert.equal(await isSharedRateLimited(pool, request, 'auth:login', 15 * 60 * 1000, 10), false);
  }
  assert.equal(await isSharedRateLimited(pool, request, 'auth:login', 15 * 60 * 1000, 10), true);
});

test('shared buckets isolate clients and endpoint categories', async () => {
  const { pool } = createCounterPool();
  const first = requestFor('203.0.113.11');
  const second = requestFor('203.0.113.12');
  for (let attempt = 0; attempt < 5; attempt += 1) {
    assert.equal(await isSharedRateLimited(pool, first, 'auth:registration', 60 * 60 * 1000, 5), false);
  }
  assert.equal(await isSharedRateLimited(pool, first, 'auth:registration', 60 * 60 * 1000, 5), true);
  assert.equal(await isSharedRateLimited(pool, second, 'auth:registration', 60 * 60 * 1000, 5), false);
  assert.equal(await isSharedRateLimited(pool, first, 'public:chat', 10 * 60 * 1000, 30), false);
});

test('shared limiter fails closed when PostgreSQL is unavailable', async () => {
  const brokenPool = { query: async () => { throw new Error('database unavailable'); } } as unknown as Pool;
  assert.equal(await isSharedRateLimited(brokenPool, requestFor('203.0.113.13'), 'public:chat', 600_000, 30), true);
});

test('shared limiter fails closed when PostgreSQL returns no counter row', async () => {
  const emptyPool = { query: async () => ({ rows: [], rowCount: 0 }) } as unknown as Pool;
  assert.equal(await isSharedRateLimited(emptyPool, requestFor('203.0.113.15'), 'auth:login', 900_000, 10), true);
});

test('successful login reset deletes only the active bucket for the client', async () => {
  const statements: string[] = [];
  const pool = { query: async (sql: string) => { statements.push(sql); return { rows: [], rowCount: 1 }; } } as unknown as Pool;
  await clearSharedRateLimit(pool, requestFor('203.0.113.14'), 'auth:login', 15 * 60 * 1000);
  assert.equal(statements.length, 1);
  assert.match(statements[0], /DELETE FROM rate_limit_counters/);
  assert.match(statements[0], /rate_limit_counters\\.bucket = \\$1/);
  assert.match(statements[0], /rate_limit_counters\\.window_started_at = active_window\\.window_started_at/);
});

test('failed login counter reset is non-blocking and logs only the error class', async () => {
  const originalError = console.error;
  const logged: unknown[][] = [];
  console.error = (...args: unknown[]) => { logged.push(args); };
  try {
    const brokenPool = { query: async () => { throw new Error('database connection details'); } } as unknown as Pool;
    await assert.doesNotReject(() => clearSharedRateLimit(
      brokenPool,
      requestFor('203.0.113.16'),
      'auth:login',
      15 * 60 * 1000,
    ));
    assert.deepEqual(logged, [['Shared rate limiter reset failed:', 'Error']]);
    assert.equal(JSON.stringify(logged).includes('database connection details'), false);
  } finally {
    console.error = originalError;
  }
});

test('shared limiter stores only a stable HMAC digest instead of a raw client IP', async () => {
  const captured: unknown[][] = [];
  const pool = {
    query: async (_sql: string, values?: unknown[]) => {
      if (values) captured.push(values);
      return { rows: [{ hit_count: captured.length }], rowCount: 1 };
    },
  } as unknown as Pool;
  const ip = '203.0.113.77';

  await isSharedRateLimited(pool, requestFor(ip), 'privacy:test', 60_000, 5);
  await isSharedRateLimited(pool, requestFor(ip), 'privacy:test', 60_000, 5);

  assert.equal(captured.length, 2);
  const firstDigest = captured[0][1];
  const secondDigest = captured[1][1];
  assert.equal(typeof firstDigest, 'string');
  assert.match(firstDigest as string, /^[a-f0-9]{64}$/);
  assert.equal(secondDigest, firstDigest);
  assert.notEqual(firstDigest, ip);
  assert.equal(captured.some((values) => values.includes(ip)), false);
});
