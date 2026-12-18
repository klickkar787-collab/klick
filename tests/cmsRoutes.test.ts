import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import type { Pool } from 'pg';
import { createCmsRouter } from '../src/server/cmsRoutes.ts';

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

test('CMS admin write rejects same-host cross-scheme Origin before database writes', async () => {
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
        Origin: `https://127.0.0.1:${address.port}`,
        Cookie: 'klickkar_session=test-session',
      },
      body: JSON.stringify({
        bundle: { services: [], offers: [], siteContent: {} },
      }),
    });
    assert.equal(response.status, 403);
    assert.equal(poolState.getConnectCalls(), 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
