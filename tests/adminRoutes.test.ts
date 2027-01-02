import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import type { Pool } from 'pg';

import { createAdminRouter } from '../src/server/adminRoutes.ts';
import { SESSION_COOKIE_NAME } from '../src/server/authRoutes.ts';

const adminId = '123e4567-e89b-42d3-a456-426614174000';
const actorId = '223e4567-e89b-42d3-a456-426614174001';


test('admin password reset rejects malformed payloads and out-of-range password lengths before opening a transaction', async () => {
  let connectionAttempts = 0;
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
    query: async () => ({ rows: [adminRow], rowCount: 1 }),
    connect: async () => {
      connectionAttempts += 1;
      throw new Error('Invalid password payload must not open a transaction');
    },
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
    for (const password of [[], null, 42, {}, '', 'x'.repeat(11), 'x'.repeat(257)]) {
      const response = await fetch(`${baseUrl}/api/admin/users/${adminId}/password`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Origin: baseUrl,
          Cookie: `${SESSION_COOKIE_NAME}=test-session`,
        },
        body: JSON.stringify({ password }),
      });
      assert.equal(response.status, 400);
      assert.equal(response.headers.get('cache-control'), 'no-store');
    }
    assert.equal(connectionAttempts, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('admin cannot disable the last active administrator', async () => {
  const clientQueries: string[] = [];
  let releasedConnections = 0;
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
      release: () => { releasedConnections += 1; },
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
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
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
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
    });
    assert.equal(disableResponse.status, 409);
    assert.equal(disableResponse.headers.get('cache-control'), 'no-store');
    assert.equal(clientQueries.some((sql) => sql.includes("UPDATE user_accounts SET status = 'disabled'")), false);
    assert.equal(clientQueries.filter((sql) => sql === 'ROLLBACK').length, 2);
    assert.equal(clientQueries.includes('COMMIT'), false);
    assert.equal(releasedConnections, 2);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('admin mutation endpoints reject missing and cross-origin requests before opening a transaction', async () => {
  let connectionAttempts = 0;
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
    connect: async () => {
      connectionAttempts += 1;
      throw new Error('Mutation transaction must not start for an invalid Origin');
    },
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
    const requests = [
      fetch(`${baseUrl}/api/admin/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: `${SESSION_COOKIE_NAME}=test-session` },
        body: JSON.stringify({ name: 'New User', email: 'new@example.test', password: 'a-long-test-password', role: 'customer' }),
      }),
      fetch(`${baseUrl}/api/admin/users/${adminId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Origin: 'https://attacker.example', Cookie: `${SESSION_COOKIE_NAME}=test-session` },
        body: JSON.stringify({ status: 'Suspended' }),
      }),
      fetch(`${baseUrl}/api/admin/users/${adminId}/password`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Origin: 'https://attacker.example', Cookie: `${SESSION_COOKIE_NAME}=test-session` },
        body: JSON.stringify({ password: 'a-new-long-test-password' }),
      }),
      fetch(`${baseUrl}/api/admin/users/${adminId}`, {
        method: 'DELETE',
        headers: { Origin: 'https://attacker.example', Cookie: `${SESSION_COOKIE_NAME}=test-session` },
      }),
      fetch(`${baseUrl}/api/admin/users/${adminId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Origin: `${baseUrl}/unexpected-path`, Cookie: `${SESSION_COOKIE_NAME}=test-session` },
        body: JSON.stringify({ status: 'Suspended' }),
      }),
      fetch(`${baseUrl}/api/admin/users/${adminId}/password`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Origin: `${baseUrl}?next=attacker`, Cookie: `${SESSION_COOKIE_NAME}=test-session` },
        body: JSON.stringify({ password: 'a-new-long-test-password' }),
      }),
      fetch(`${baseUrl}/api/admin/users/${adminId}`, {
        method: 'DELETE',
        headers: { Origin: 'null', Cookie: `${SESSION_COOKIE_NAME}=test-session` },
      }),
      fetch(`${baseUrl}/api/admin/users/${adminId}`, {
        method: 'DELETE',
        headers: { Origin: `http://user@127.0.0.1:${address.port}`, Cookie: `${SESSION_COOKIE_NAME}=test-session` },
      }),
    ];
    const responses = await Promise.all(requests);
    assert.deepEqual(responses.map((response) => response.status), [403, 403, 403, 403, 403, 403, 403, 403]);
    assert.ok(responses.every((response) => response.headers.get('cache-control') === 'no-store'));
    assert.equal(connectionAttempts, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('admin disabling a provider also marks the provider profile inactive', async () => {
  const statements: string[] = [];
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
        statements.push(sql);
        if (sql.includes('SELECT id FROM user_accounts')) {
          return { rows: [{ id: actorId }, { id: adminId }], rowCount: 2 };
        }
        if (sql.includes("UPDATE user_accounts SET status = 'disabled'")) {
          return { rows: [{ role: 'provider' }], rowCount: 1 };
        }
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
    const response = await fetch(`${baseUrl}/api/admin/users/${adminId}`, {
      method: 'DELETE',
      headers: {
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
    });
    assert.equal(response.status, 204);
    assert.ok(statements.some((sql) => sql.includes("UPDATE service_providers SET status = 'inactive'")));
    assert.ok(statements.some((sql) => sql.includes('UPDATE user_sessions SET revoked_at')));
    assert.ok(statements.includes('COMMIT'));
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('admin password reset revokes existing sessions in the same transaction', async () => {
  const statements: string[] = [];
  let released = false;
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
        statements.push(sql);
        if (sql.startsWith('UPDATE user_accounts SET password_hash')) return { rows: [], rowCount: 1 };
        return { rows: [], rowCount: 1 };
      },
      release: () => { released = true; },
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
    const response = await fetch(`${baseUrl}/api/admin/users/${adminId}/password`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify({ password: 'a-new-test-password-long-enough' }),
    });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const begin = statements.indexOf('BEGIN');
    const accountUpdate = statements.findIndex((sql) => sql.startsWith('UPDATE user_accounts SET password_hash'));
    const sessionRevoke = statements.findIndex((sql) => sql.includes('UPDATE user_sessions SET revoked_at'));
    const auditInsert = statements.findIndex((sql) => sql.includes('user.password_reset'));
    const commit = statements.indexOf('COMMIT');
    assert.ok(begin >= 0);
    assert.ok(accountUpdate > begin);
    assert.ok(sessionRevoke > accountUpdate);
    assert.ok(auditInsert > sessionRevoke);
    assert.ok(commit > auditInsert);
    assert.equal(statements.includes('ROLLBACK'), false);
    assert.equal(released, true);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('admin suspension revokes the target account sessions before committing', async () => {
  const statements: string[] = [];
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
        statements.push(sql);
        if (sql.includes('SELECT id FROM user_accounts')) return { rows: [{ id: actorId }, { id: adminId }], rowCount: 2 };
        if (sql.includes('UPDATE user_accounts SET status = $2')) {
          return { rows: [{ ...adminRow, id: adminId, role: 'customer', status: 'suspended' }], rowCount: 1 };
        }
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
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify({ status: 'Suspended' }),
    });
    assert.equal(response.status, 200);
    const accountUpdate = statements.findIndex((sql) => sql.includes('UPDATE user_accounts SET status = $2'));
    const sessionRevoke = statements.findIndex((sql) => sql.includes('UPDATE user_sessions SET revoked_at'));
    const commit = statements.indexOf('COMMIT');
    assert.ok(accountUpdate >= 0);
    assert.ok(sessionRevoke > accountUpdate);
    assert.ok(commit > sessionRevoke);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('admin password reset rolls back when its audit record cannot be written', async () => {
  const statements: string[] = [];
  let released = false;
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
        statements.push(sql);
        if (sql.includes('INSERT INTO audit_log')) throw new Error('Simulated audit write failure');
        if (sql.startsWith('UPDATE user_accounts SET password_hash')) return { rows: [], rowCount: 1 };
        return { rows: [], rowCount: 1 };
      },
      release: () => { released = true; },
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
    const response = await fetch(`${baseUrl}/api/admin/users/${adminId}/password`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify({ password: 'a-new-test-password-long-enough' }),
    });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.ok(statements.includes('BEGIN'));
    assert.ok(statements.some((sql) => sql.startsWith('UPDATE user_accounts SET password_hash')));
    assert.ok(statements.some((sql) => sql.includes('UPDATE user_sessions SET revoked_at')));
    assert.ok(statements.some((sql) => sql.includes('INSERT INTO audit_log')));
    assert.equal(statements.filter((sql) => sql === 'ROLLBACK').length, 1);
    assert.equal(statements.includes('COMMIT'), false);
    assert.equal(released, true);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('admin user creation rolls back when its audit record cannot be written', async () => {
  const statements: string[] = [];
  let released = false;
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
  const createdRow = {
    id: adminId,
    email: 'new@example.test',
    full_name: 'New Customer',
    phone: null,
    company_name: null,
    role: 'customer',
    status: 'active',
    created_at: new Date('2026-12-20T00:00:00.000Z'),
    last_login_at: null,
  };
  const pool = {
    query: async () => ({ rows: [adminRow] }),
    connect: async () => ({
      query: async (sql: string) => {
        statements.push(sql);
        if (sql.includes('INSERT INTO user_accounts')) return { rows: [createdRow], rowCount: 1 };
        if (sql.includes('INSERT INTO audit_log')) throw new Error('Simulated audit write failure');
        return { rows: [], rowCount: 1 };
      },
      release: () => { released = true; },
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
    const response = await fetch(`${baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify({
        name: 'New Customer',
        email: 'new@example.test',
        password: 'a-long-test-password',
        role: 'customer',
      }),
    });
    assert.equal(response.status, 503);
    assert.ok(statements.includes('BEGIN'));
    assert.ok(statements.some((sql) => sql.includes('INSERT INTO user_accounts')));
    assert.ok(statements.some((sql) => sql.includes('INSERT INTO audit_log')));
    assert.ok(statements.includes('ROLLBACK'));
    assert.equal(statements.includes('COMMIT'), false);
    assert.equal(released, true);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('admin account status change rolls back when its audit record cannot be written', async () => {
  const statements: string[] = [];
  let released = false;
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
        statements.push(sql);
        if (sql.includes('SELECT id FROM user_accounts')) {
          return { rows: [{ id: actorId }, { id: adminId }], rowCount: 2 };
        }
        if (sql.includes('UPDATE user_accounts SET status = $2')) {
          return { rows: [{ ...adminRow, id: adminId, role: 'customer', status: 'suspended' }], rowCount: 1 };
        }
        if (sql.includes('INSERT INTO audit_log')) throw new Error('Simulated audit write failure');
        return { rows: [], rowCount: 1 };
      },
      release: () => { released = true; },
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
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify({ status: 'Suspended' }),
    });
    assert.equal(response.status, 503);
    assert.ok(statements.includes('BEGIN'));
    assert.ok(statements.some((sql) => sql.includes('UPDATE user_accounts SET status = $2')));
    assert.ok(statements.some((sql) => sql.includes('UPDATE user_sessions SET revoked_at')));
    assert.ok(statements.some((sql) => sql.includes('INSERT INTO audit_log')));
    assert.ok(statements.includes('ROLLBACK'));
    assert.equal(statements.includes('COMMIT'), false);
    assert.equal(released, true);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('runtime database target diagnostic is admin-only, no-store, and exposes no branch identifier', async () => {
  const expectedBranch = 'br-falling-thunder-a14kjtu7';
  const previousExpectedBranch = process.env.KLICKKAR_EXPECTED_NEON_BRANCH_ID;
  process.env.KLICKKAR_EXPECTED_NEON_BRANCH_ID = expectedBranch;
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
  const queries: string[] = [];
  const pool = {
    query: async (sql: string) => {
      queries.push(sql);
      if (sql.includes('current_setting')) return { rows: [{ branch_id: expectedBranch }] };
      return { rows: [adminRow] };
    },
  } as unknown as Pool;

  const app = express();
  app.use('/api/admin', createAdminRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start admin test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const unauthenticated = await fetch(`${baseUrl}/api/admin/system/database-target`);
    assert.equal(unauthenticated.status, 401);
    assert.equal(unauthenticated.headers.get('cache-control'), 'no-store');
    assert.equal(queries.some((sql) => sql.includes('current_setting')), false);

    const authenticated = await fetch(`${baseUrl}/api/admin/system/database-target`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session` },
    });
    assert.equal(authenticated.status, 200);
    assert.equal(authenticated.headers.get('cache-control'), 'no-store');
    const payload = await authenticated.json();
    assert.deepEqual(payload, {
      status: 'verified',
      expectedBranchConfigured: true,
      connectedToExpectedBranch: true,
    });
    assert.equal(JSON.stringify(payload).includes(expectedBranch), false);
    assert.equal(queries.filter((sql) => sql.includes('current_setting')).length, 1);
  } finally {
    if (previousExpectedBranch === undefined) delete process.env.KLICKKAR_EXPECTED_NEON_BRANCH_ID;
    else process.env.KLICKKAR_EXPECTED_NEON_BRANCH_ID = previousExpectedBranch;
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('runtime database target diagnostic fails closed when the runtime database query errors', async () => {
  const previousExpectedBranch = process.env.KLICKKAR_EXPECTED_NEON_BRANCH_ID;
  process.env.KLICKKAR_EXPECTED_NEON_BRANCH_ID = 'br-falling-thunder-a14kjtu7';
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
    query: async (sql: string) => {
      if (sql.includes('current_setting')) throw new Error('Simulated database connection failure');
      return { rows: [adminRow] };
    },
  } as unknown as Pool;

  const app = express();
  app.use('/api/admin', createAdminRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start admin test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const response = await fetch(`${baseUrl}/api/admin/system/database-target`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session` },
    });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { status: 'unavailable' });
  } finally {
    if (previousExpectedBranch === undefined) delete process.env.KLICKKAR_EXPECTED_NEON_BRANCH_ID;
    else process.env.KLICKKAR_EXPECTED_NEON_BRANCH_ID = previousExpectedBranch;
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('non-admin accounts cannot read admin user records', async () => {
  let authenticationQueries = 0;
  const providerRow = {
    id: actorId,
    email: 'provider@example.test',
    full_name: 'Test Provider',
    phone: null,
    company_name: null,
    role: 'provider',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const pool = {
    query: async () => {
      authenticationQueries += 1;
      return { rows: [providerRow] };
    },
  } as unknown as Pool;

  const app = express();
  app.use('/api/admin', createAdminRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start admin test server');
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/admin/users`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session` },
    });
    assert.equal(response.status, 403);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { error: 'Insufficient permissions.' });
    // Only the session-to-user authentication lookup may run; the admin handler must not query user records.
    assert.equal(authenticationQueries, 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('suspended accounts cannot enter admin routes', async () => {
  const suspendedAdmin = {
    id: actorId,
    email: 'admin@example.test',
    full_name: 'Suspended Admin',
    phone: null,
    company_name: null,
    role: 'admin',
    status: 'suspended',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const pool = {
    query: async () => ({ rows: [suspendedAdmin] }),
  } as unknown as Pool;

  const app = express();
  app.use('/api/admin', createAdminRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start admin test server');
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/admin/users`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session` },
    });
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('admin user disable rolls back session revocation and provider deactivation when audit logging fails', async () => {
  const statements: string[] = [];
  let released = false;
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
        statements.push(sql.replace(/\s+/g, ' ').trim());
        if (sql.includes('SELECT id FROM user_accounts')) {
          return { rows: [{ id: actorId }, { id: adminId }], rowCount: 2 };
        }
        if (sql.includes("UPDATE user_accounts SET status = 'disabled'")) {
          return { rows: [{ role: 'provider' }], rowCount: 1 };
        }
        if (sql.includes('INSERT INTO audit_log')) throw new Error('Audit storage unavailable');
        return { rows: [], rowCount: 1 };
      },
      release: () => { released = true; },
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
    const response = await fetch(`${baseUrl}/api/admin/users/${adminId}`, {
      method: 'DELETE',
      headers: {
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
    });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { error: 'Unable to disable user account.' });
    assert.ok(statements.some((sql) => sql.includes('UPDATE user_sessions SET revoked_at')));
    assert.ok(statements.some((sql) => sql.includes("UPDATE service_providers SET status = 'inactive'")));
    assert.ok(statements.includes('ROLLBACK'));
    assert.equal(statements.includes('COMMIT'), false);
    assert.equal(released, true);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('admin self-disable and malformed account IDs are rejected before opening a transaction', async () => {
  let connectionAttempts = 0;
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
    connect: async () => {
      connectionAttempts += 1;
      throw new Error('Rejected admin account mutation must not open a transaction');
    },
  } as unknown as Pool;

  const app = express();
  app.use(express.json());
  app.use('/api/admin', createAdminRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start admin test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const headers = {
    'Content-Type': 'application/json',
    Origin: baseUrl,
    Cookie: `${SESSION_COOKIE_NAME}=test-session`,
  };

  try {
    const responses = await Promise.all([
      fetch(`${baseUrl}/api/admin/users/${actorId}/status`, {
        method: 'PATCH', headers, body: JSON.stringify({ status: 'Suspended' }),
      }),
      fetch(`${baseUrl}/api/admin/users/${actorId}`, { method: 'DELETE', headers }),
      fetch(`${baseUrl}/api/admin/users/not-a-uuid/status`, {
        method: 'PATCH', headers, body: JSON.stringify({ status: 'Disabled' }),
      }),
      fetch(`${baseUrl}/api/admin/users/not-a-uuid/password`, {
        method: 'PATCH', headers, body: JSON.stringify({ password: 'a-valid-length-test-password' }),
      }),
      fetch(`${baseUrl}/api/admin/users/not-a-uuid`, { method: 'DELETE', headers }),
      ...[[], { status: [] }, { status: 'active' }, { status: 'suspended' }].map((body) => fetch(
        `${baseUrl}/api/admin/users/${adminId}/status`,
        { method: 'PATCH', headers, body: JSON.stringify(body) },
      )),
    ]);

    assert.deepEqual(responses.map((response) => response.status), [400, 400, 400, 400, 400, 400, 400, 400, 400]);
    assert.ok(responses.every((response) => response.headers.get('cache-control') === 'no-store'));
    assert.equal(connectionAttempts, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('admin provider creation rolls back the account when provider profile creation fails', async () => {
  const statements: string[] = [];
  let releaseCalls = 0;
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
  const createdProvider = {
    id: adminId,
    email: 'provider@example.test',
    full_name: 'New Provider',
    phone: '9999999999',
    company_name: null,
    role: 'provider',
    status: 'active',
    created_at: new Date('2026-12-22T00:00:00.000Z'),
    last_login_at: null,
  };
  const pool = {
    query: async () => ({ rows: [adminRow] }),
    connect: async () => ({
      query: async (sql: string) => {
        statements.push(sql);
        if (sql.includes('INSERT INTO user_accounts')) return { rows: [createdProvider], rowCount: 1 };
        if (sql.includes('INSERT INTO service_providers')) throw new Error('Simulated provider profile insert failure');
        return { rows: [], rowCount: 1 };
      },
      release: () => { releaseCalls += 1; },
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
    const response = await fetch(`${baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify({
        name: 'New Provider',
        email: 'provider@example.test',
        password: 'a-long-provider-password',
        phone: '9999999999',
        role: 'provider',
      }),
    });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.ok(statements.includes('BEGIN'));
    assert.ok(statements.some((sql) => sql.includes('INSERT INTO user_accounts')));
    assert.ok(statements.some((sql) => sql.includes('INSERT INTO service_providers')));
    assert.ok(statements.includes('ROLLBACK'));
    assert.equal(statements.some((sql) => sql.includes('INSERT INTO audit_log')), false);
    assert.equal(statements.includes('COMMIT'), false);
    assert.equal(releaseCalls, 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('admin provider creation commits the account, provider profile, and audit record together', async () => {
  const statements: string[] = [];
  const statementValues: Array<{ sql: string; values?: unknown[] }> = [];
  let releaseCalls = 0;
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
  const createdProvider = {
    id: adminId,
    email: 'provider@example.test',
    full_name: 'New Provider',
    phone: '9999999999',
    company_name: null,
    role: 'provider',
    status: 'active',
    created_at: new Date('2026-12-22T00:00:00.000Z'),
    last_login_at: null,
  };
  const pool = {
    query: async () => ({ rows: [adminRow] }),
    connect: async () => ({
      query: async (sql: string, values?: unknown[]) => {
        statements.push(sql);
        statementValues.push({ sql, values });
        if (sql.includes('INSERT INTO user_accounts')) return { rows: [createdProvider], rowCount: 1 };
        return { rows: [], rowCount: 1 };
      },
      release: () => { releaseCalls += 1; },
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
    const response = await fetch(`${baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify({
        name: 'New Provider',
        email: 'provider@example.test',
        password: 'a-long-provider-password',
        phone: '+91 99999 99999',
        role: 'provider',
        partnerType: 'field_sales',
      }),
    });
    assert.equal(response.status, 201);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const payload = await response.json();
    assert.equal(payload.user.id, adminId);
    assert.equal(payload.user.role, 'provider');
    assert.equal(payload.user.partnerType, 'field_sales');
    const providerProfileValues = statementValues.find((item) => item.sql.includes('INSERT INTO service_providers'))?.values;
    assert.ok(providerProfileValues);
    assert.equal(JSON.parse(String(providerProfileValues[4])).partnerType, 'field_sales');
    const begin = statements.indexOf('BEGIN');
    const accountInsert = statements.findIndex((sql) => sql.includes('INSERT INTO user_accounts'));
    const profileInsert = statements.findIndex((sql) => sql.includes('INSERT INTO service_providers'));
    const auditInsert = statements.findIndex((sql) => sql.includes('INSERT INTO audit_log'));
    const commit = statements.indexOf('COMMIT');
    assert.ok(begin >= 0);
    assert.ok(accountInsert > begin);
    assert.ok(profileInsert > accountInsert);
    assert.ok(auditInsert > profileInsert);
    assert.ok(commit > auditInsert);
    assert.equal(statements.includes('ROLLBACK'), false);
    assert.equal(releaseCalls, 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});



test('admin can classify an existing provider profile as Field Sales and audit the change', async () => {
  const partnerId = '123e4567-e89b-42d3-a456-426614174099';
  const statements: Array<{ sql: string; values?: unknown[] }> = [];
  const adminRow = {
    id: actorId, email: 'admin@example.test', full_name: 'Test Admin',
    phone: null, company_name: null, role: 'admin', status: 'active',
    password_hash: 'not-used', created_at: new Date('2026-12-18T00:00:00.000Z'), last_login_at: null,
  };
  const partnerRow = {
    id: partnerId, email: 'field.sales@example.test', full_name: 'Field Sales Partner',
    phone: '9999999999', company_name: null, role: 'provider', status: 'active',
    created_at: new Date('2026-12-22T00:00:00.000Z'), last_login_at: null, partner_type: 'field_sales',
  };
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      statements.push({ sql, values });
      if (sql.includes('UPDATE service_providers sp')) return { rows: [{ user_id: partnerId }], rowCount: 1 };
      if (sql.includes('SELECT u.id, u.email')) return { rows: [partnerRow], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async () => ({ rows: [adminRow], rowCount: 1 }),
    connect: async () => client,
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
    const response = await fetch(`${baseUrl}/api/admin/users/${partnerId}/partner-type`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify({ partnerType: 'field_sales' }),
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const payload = await response.json();
    assert.equal(payload.user.role, 'provider');
    assert.equal(payload.user.partnerType, 'field_sales');
    const typeUpdate = statements.find((item) => item.sql.includes('UPDATE service_providers sp'));
    assert.ok(typeUpdate);
    assert.match(typeUpdate.sql, /jsonb_build_object\('partnerType', \$2\)/);
    assert.deepEqual(typeUpdate.values, [partnerId, 'field_sales']);
    assert.ok(statements.some((item) => item.sql.includes("'partner.type_changed'")));
    assert.ok(statements.some((item) => item.sql === 'BEGIN'));
    assert.ok(statements.some((item) => item.sql === 'COMMIT'));
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('admin rejects unsupported Partner types before opening a transaction', async () => {
  let connectionAttempts = 0;
  const adminRow = {
    id: actorId, email: 'admin@example.test', full_name: 'Test Admin',
    phone: null, company_name: null, role: 'admin', status: 'active',
    password_hash: 'not-used', created_at: new Date('2026-12-18T00:00:00.000Z'), last_login_at: null,
  };
  const pool = {
    query: async () => ({ rows: [adminRow], rowCount: 1 }),
    connect: async () => {
      connectionAttempts += 1;
      throw new Error('Unsupported Partner type must not open a transaction');
    },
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
    const response = await fetch(`${baseUrl}/api/admin/users/${adminId}/partner-type`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify({ partnerType: 'finance' }),
    });
    assert.equal(response.status, 400);
    assert.equal(connectionAttempts, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('admin duplicate account creation rolls back cleanly without writing an audit record', async () => {
  const statements: string[] = [];
  let releaseCalls = 0;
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
        statements.push(sql);
        if (sql.includes('INSERT INTO user_accounts')) return { rows: [], rowCount: 0 };
        return { rows: [], rowCount: 1 };
      },
      release: () => { releaseCalls += 1; },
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
    const response = await fetch(`${baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify({
        name: 'Existing Customer',
        email: 'EXISTING@example.test',
        password: 'a-long-test-password',
        phone: '+91 ',
        role: 'customer',
      }),
    });
    assert.equal(response.status, 409);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { error: 'An account with this email already exists.' });
    assert.ok(statements.includes('BEGIN'));
    assert.ok(statements.some((sql) => sql.includes('INSERT INTO user_accounts')));
    assert.ok(statements.includes('ROLLBACK'));
    assert.equal(statements.some((sql) => sql.includes('INSERT INTO audit_log')), false);
    assert.equal(statements.includes('COMMIT'), false);
    assert.equal(releaseCalls, 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('admin account creation rejects privileged or invalid roles before opening a transaction', async () => {
  let connectionAttempts = 0;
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
    connect: async () => {
      connectionAttempts += 1;
      throw new Error('Invalid account role must be rejected before opening a transaction');
    },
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
    const invalidAccounts: unknown[] = [
      [],
      ...['admin', 'superadmin', '', null].map((role) => ({
        name: 'Attempted Privileged User', email: 'attempt@example.test',
        password: 'a-long-test-password', role,
      })),
      {
        name: 'Invalid Partner Type', email: 'bad-partner-type@example.test',
        password: 'a-long-test-password', role: 'provider', partnerType: 'finance',
      },
      {
        name: 'Customer With Partner Type', email: 'bad-customer-type@example.test',
        password: 'a-long-test-password', role: 'customer', partnerType: 'field_sales',
      },
      {
        name: 'Oversized Phone', email: 'phone@example.test',
        password: 'a-long-test-password', role: 'customer', phone: '9'.repeat(41),
      },
      {
        name: 'Oversized Company', email: 'company@example.test',
        password: 'a-long-test-password', role: 'customer', companyName: 'C'.repeat(161),
      },
    ];
    const responses = await Promise.all(invalidAccounts.map((body) => fetch(`${baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify(body),
    })));

    assert.ok(responses.every((response) => response.status === 400));
    assert.ok(responses.every((response) => response.headers.get('cache-control') === 'no-store'));
    assert.ok(responses.every((response) => response.headers.get('content-type')?.includes('application/json')));
    assert.equal(connectionAttempts, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('admin user creation rejects overlong profile fields before opening a transaction', async () => {
  let connectionAttempts = 0;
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
    query: async () => ({ rows: [adminRow], rowCount: 1 }),
    connect: async () => {
      connectionAttempts += 1;
      throw new Error('Invalid profile fields must not open a transaction');
    },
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
    const valid = {
      name: 'New Customer',
      email: 'new@example.test',
      password: 'a-long-test-password',
      role: 'customer',
    };
    const payloads = [
      { ...valid, phone: '1'.repeat(41) },
      { ...valid, phone: '1234567890' },
      { ...valid, phone: '987654321' },
      { ...valid, phone: '+1 9876543210' },
      { ...valid, phone: '+91 5123456789' },
      { ...valid, companyName: 'C'.repeat(161) },
      { ...valid, name: 'N'.repeat(161) },
    ];
    const responses = await Promise.all(payloads.map((payload) => fetch(`${baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify(payload),
    })));

    assert.deepEqual(responses.map((response) => response.status), [400, 400, 400, 400, 400, 400, 400]);
    assert.ok(responses.every((response) => response.headers.get('cache-control') === 'no-store'));
    assert.equal(connectionAttempts, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('admin user list serializes only allowlisted public account fields', async () => {
  const adminRow = {
    id: actorId,
    email: 'admin@example.test',
    full_name: 'Test Admin',
    phone: null,
    company_name: null,
    role: 'admin',
    status: 'active',
    password_hash: 'auth-password-hash-must-not-leak',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const listedUser = {
    id: adminId,
    email: 'provider@example.test',
    full_name: 'Test Provider',
    phone: '+919876543210',
    company_name: 'Example Services',
    role: 'provider',
    status: 'active',
    created_at: new Date('2026-12-17T00:00:00.000Z'),
    last_login_at: new Date('2026-12-19T10:30:00.000Z'),
    partner_type: 'field_sales',
    password_hash: 'list-password-hash-must-not-leak',
    passwordHash: 'camel-password-hash-must-not-leak',
    session_token: 'session-token-must-not-leak',
    sessionToken: 'camel-session-token-must-not-leak',
  };
  const statements: string[] = [];
  const pool = {
    query: async (sql: string) => {
      statements.push(sql);
      if (sql.includes('FROM user_sessions')) return { rows: [adminRow] };
      if (sql.includes('FROM user_accounts')) return { rows: [listedUser] };
      throw new Error('Unexpected admin user-list query');
    },
  } as unknown as Pool;

  const app = express();
  app.use('/api/admin', createAdminRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start admin test server');

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/admin/users`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session` },
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const body = await response.text();
    assert.deepEqual(JSON.parse(body), {
      users: [{
        id: adminId,
        email: 'provider@example.test',
        name: 'Test Provider',
        phone: '+919876543210',
        companyName: 'Example Services',
        role: 'provider',
        partnerType: 'field_sales',
        status: 'Active',
        createdAt: '2026-12-17',
        lastLogin: '2026-12-19T10:30:00.000Z',
      }],
    });
    for (const secret of [
      'auth-password-hash-must-not-leak',
      'list-password-hash-must-not-leak',
      'camel-password-hash-must-not-leak',
      'session-token-must-not-leak',
      'camel-session-token-must-not-leak',
    ]) assert.equal(body.includes(secret), false, `Admin user list must not expose ${secret}`);
    assert.match(statements.find((sql) => sql.includes('FROM user_accounts')) || '',
      /SELECT u\\.id, u\\.email, u\\.full_name, u\\.phone, u\\.company_name, u\\.role, u\\.status, u\\.created_at, u\\.last_login_at/i);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

