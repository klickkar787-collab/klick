import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import type { Pool } from 'pg';
import { createAdminRouter } from '../src/server/adminRoutes.ts';

const adminId = '123e4567-e89b-42d3-a456-426614174000';
const actorId = '223e4567-e89b-42d3-a456-426614174001';

test('admin cannot disable the last active administrator', async () => {
  const clientQueries: string[] = [];
  const adminRow = {
    id: actorId,
    email: 'admin@example.test',
    full_name: 'Test Admin',
    phone: null,
    company_name: null,
    role: 'admin',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const pool = {
    query: async () => ({ rows: [adminRow] }),
    connect: async () => ({
      query: async (sql: string) => {
        clientQueries.push(sql);
        if (sql.includes('SELECT id FROM user_accounts')) return { rows: [{ id: adminId }], rowCount: 1 };
        return { rows: [], rowCount: 1 };
      },
      release: () => undefined,
    }),
  } as unknown as Pool;

  const app = express();
  app.use(express.json());
  app.use('/api/admin', createAdminRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start admin test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const response = await fetch(`${baseUrl}/api/admin/users/${adminId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: 'klickkar_session=test-session',
      },
      body: JSON.stringify({ status: 'Suspended' }),
    });
    assert.equal(response.status, 409);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(clientQueries.some((sql) => sql.includes('UPDATE user_accounts SET status')), false);
    assert.equal(clientQueries.includes('ROLLBACK'), true);

    const disableResponse = await fetch(`${baseUrl}/api/admin/users/${adminId}`, {
      method: 'DELETE',
      headers: {
        Origin: baseUrl,
        Cookie: 'klickkar_session=test-session',
      },
    });
    assert.equal(disableResponse.status, 409);
    assert.equal(clientQueries.some((sql) => sql.includes("UPDATE user_accounts SET status = 'disabled'")), false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
