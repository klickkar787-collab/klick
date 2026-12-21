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
  assert.match(statements[0], /bucket = \$1/);
});
