import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import type { Pool } from 'pg';

import { createAuthRouter, requireAuthenticated, SESSION_COOKIE_NAME } from '../src/server/authRoutes.ts';
import { hashPassword, hashSessionToken } from '../src/server/authCrypto.ts';

async function withAuthServer(run: (baseUrl: string) => Promise<void>, clientHost = '127.0.0.1', pool: Pool | null = null) {
  const app = express();
  app.set('trust proxy', 1);
  app.use((req, _res, next) => {
    req.headers['x-forwarded-for'] = clientHost;
    next();
  });
  app.use(express.json());
  app.use('/api/auth', createAuthRouter(pool));
  const server = app.listen(0, '0.0.0.0');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start auth test server');
  try {
    await run(`http://${clientHost}:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test('auth login rejects missing or mismatched Origin before database access', async () => {
  let databaseConnections = 0;
  const pool = {
    connect: async () => {
      databaseConnections += 1;
      throw new Error('Origin validation must run before database access');
    },
  } as unknown as Pool;

  await withAuthServer(async (baseUrl) => {
    const missingOrigin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'test@example.com', password: 'a-very-long-test-password' }),
    });
    assert.equal(missingOrigin.status, 403);
    assert.equal(missingOrigin.headers.get('cache-control'), 'no-store');

    const mismatchedOrigin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://attacker.example',
      },
      body: JSON.stringify({ email: 'test@example.com', password: 'a-very-long-test-password' }),
    });
    assert.equal(mismatchedOrigin.status, 403);
    assert.equal(mismatchedOrigin.headers.get('cache-control'), 'no-store');

    const sameHostWrongScheme = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl.replace('http://', 'https://'),
      },
      body: JSON.stringify({ email: 'test@example.com', password: 'a-very-long-test-password' }),
    });
    assert.equal(sameHostWrongScheme.status, 403);
    assert.equal(sameHostWrongScheme.headers.get('cache-control'), 'no-store');

    const originsWithUnexpectedComponents = [
      `${baseUrl}/unexpected-path`,
      `${baseUrl}?next=attacker`,
      'null',
      baseUrl.replace('http://', 'http://user@'),
    ];
    const malformedOriginResponses = await Promise.all(originsWithUnexpectedComponents.map((origin) =>
      fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: origin,
        },
        body: JSON.stringify({ email: 'test@example.com', password: 'a-very-long-test-password' }),
      }),
    ));
    assert.deepEqual(malformedOriginResponses.map((response) => response.status), [403, 403, 403, 403]);
    assert.ok(malformedOriginResponses.every((response) => response.headers.get('cache-control') === 'no-store'));
    assert.equal(databaseConnections, 0);
  }, '127.0.0.1', pool);
});

test('auth endpoints fail closed when the database is not configured', async () => {
  await withAuthServer(async (baseUrl) => {
    const headers = {
      'Content-Type': 'application/json',
      Origin: baseUrl,
    };
    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ email: 'test@example.com', password: 'a-very-long-test-password' }),
    });
    assert.equal(login.status, 503);

    const session = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(session.status, 503);
    assert.equal(session.headers.get('cache-control'), 'no-store');

    const logout = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Origin: baseUrl },
    });
    assert.equal(logout.status, 503);
  });
});

test('auth login rate limit blocks repeated attempts from one client', async () => {
  await withAuthServer(async (baseUrl) => {
    const headers = { 'Content-Type': 'application/json', Origin: baseUrl };
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 11; attempt += 1) {
      const response = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ email: 'test@example.com', password: 'a-very-long-test-password' }),
      });
      statuses.push(response.status);
    }
    assert.ok(statuses.includes(503));
    assert.equal(statuses.at(-1), 429);
  }, '127.0.0.2');
});

test('customer registration rejects invalid Indian mobile numbers before database access', async () => {
  let databaseConnections = 0;
  const pool = {
    connect: async () => {
      databaseConnections += 1;
      throw new Error('Invalid phone numbers must not reach the database.');
    },
  } as unknown as Pool;

  await withAuthServer(async (baseUrl) => {
    const invalidPhones = [
      '1234567890',
      '987654321',
      '98765432100',
      'abcdefghij',
      '+1 9876543210',
      '+91 5123456789',
    ];

    for (const phone of invalidPhones) {
      const response = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: baseUrl },
        body: JSON.stringify({
          name: 'Test Customer',
          email: 'invalid-phone@example.com',
          phone,
          password: 'a-very-long-test-password',
        }),
      });
      assert.equal(response.status, 400, `Expected ${phone} to be rejected`);
    }

    assert.equal(databaseConnections, 0);
  }, '127.0.0.9', pool);
});

test('customer registration handles database connection failures', async () => {
  const unavailablePool = {
    connect: async () => { throw new Error('Database connection unavailable'); },
  } as unknown as Pool;

  await withAuthServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({
        name: 'Test Customer',
        email: 'connection-failure@example.com',
        phone: '+91 9876543210',
        password: 'a-very-long-test-password',
      }),
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      error: 'Account registration is temporarily unavailable.',
    });
  }, '127.0.0.4', unavailablePool);
});

test('customer registration has an independent per-client rate limit', async () => {
  await withAuthServer(async (baseUrl) => {
    const headers = { 'Content-Type': 'application/json', Origin: baseUrl };
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const response = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: 'Test Customer',
          email: `customer-${attempt}@example.com`,
          phone: '+91 9876543210',
          password: 'a-very-long-test-password',
        }),
      });
      statuses.push(response.status);
    }
    assert.deepEqual(statuses, [503, 503, 503, 503, 503, 429]);
  }, '127.0.0.3');
});


test('auth session lookup safely rejects a malformed encoded session cookie', async () => {
  let databaseQueries = 0;
  const pool = {
    query: async () => {
      databaseQueries += 1;
      return { rows: [], rowCount: 0 };
    },
  } as unknown as Pool;

  await withAuthServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=%E0%A4%A` },
    });
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: 'Not authenticated.' });
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(databaseQueries, 0);
  }, '127.0.0.5', pool);
});

test('login rechecks account status under lock before creating a session', async () => {
  const password = 'a-very-long-test-password';
  const passwordHash = await hashPassword(password);
  const user = {
    id: '923e4567-e89b-42d3-a456-426614174008',
    email: 'race@example.com',
    full_name: 'Race Test',
    phone: '+919876543215',
    company_name: null,
    role: 'customer',
    status: 'active',
    password_hash: passwordHash,
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const calls: string[] = [];
  const client = {
    query: async (sql: string) => {
      calls.push(sql);
      if (sql.includes('SELECT status, password_hash FROM user_accounts')) {
        return { rows: [{ status: 'suspended', password_hash: passwordHash }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => sql.includes('INSERT INTO rate_limit_counters')
      ? { rows: [{ hit_count: 1 }], rowCount: 1 }
      : sql.includes('FROM user_accounts')
        ? { rows: [user], rowCount: 1 }
        : { rows: [], rowCount: 0 },
    connect: async () => client,
  } as unknown as Pool;

  await withAuthServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ email: user.email, password }),
    });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), {
      error: 'This account is not active. Please contact the administrator.',
    });
    assert.ok(calls.includes('BEGIN'));
    assert.ok(calls.includes('ROLLBACK'));
    assert.equal(calls.some((sql) => sql.includes('INSERT INTO user_sessions')), false);
    assert.equal(response.headers.get('set-cookie'), null);
  }, '127.0.0.6', pool);
});

test('login rejects a password hash changed before the account row is locked', async () => {
  const password = 'a-very-long-test-password';
  const passwordHash = await hashPassword(password);
  const user = {
    id: 'a23e4567-e89b-42d3-a456-426614174009',
    email: 'password-race@example.com',
    full_name: 'Password Race Test',
    phone: '+919876543216',
    company_name: null,
    role: 'customer',
    status: 'active',
    password_hash: passwordHash,
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const calls: string[] = [];
  const client = {
    query: async (sql: string) => {
      calls.push(sql);
      if (sql.includes('SELECT status, password_hash FROM user_accounts')) {
        return { rows: [{ status: 'active', password_hash: 'new-password-hash-after-reset' }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => sql.includes('INSERT INTO rate_limit_counters')
      ? { rows: [{ hit_count: 1 }], rowCount: 1 }
      : { rows: [user], rowCount: 1 },
    connect: async () => client,
  } as unknown as Pool;

  await withAuthServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ email: user.email, password }),
    });
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: 'Invalid email address or password.' });
    assert.ok(calls.includes('ROLLBACK'));
    assert.equal(calls.some((sql) => sql.includes('INSERT INTO user_sessions')), false);
    assert.equal(response.headers.get('set-cookie'), null);
  }, '127.0.0.7', pool);
});


test('admin authorization rejects missing, revoked, suspended, and non-admin sessions', async () => {
  let databaseQueries = 0;
  let authorizationSql = '';
  let row: Record<string, unknown> | null = null;
  const pool = {
    query: async (sql: string) => {
      databaseQueries += 1;
      authorizationSql = sql;
      return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
    },
  } as unknown as Pool;
  const app = express();
  app.get('/admin-only', requireAuthenticated(pool, 'admin'), (_req, res) => res.status(200).json({ ok: true }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start authorization test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const cookie = `${SESSION_COOKIE_NAME}=test-session`;

  try {
    const missing = await fetch(`${baseUrl}/admin-only`);
    assert.equal(missing.status, 401);
    assert.equal(databaseQueries, 0);

    const revoked = await fetch(`${baseUrl}/admin-only`, { headers: { Cookie: cookie } });
    assert.equal(revoked.status, 401);
    assert.equal(databaseQueries, 1);
    assert.doesNotMatch(authorizationSql, /password_hash/i, 'authorization middleware must not fetch password hashes');

    row = {
      id: '923e4567-e89b-42d3-a456-426614174008',
      email: 'customer@example.test',
      full_name: 'Test Customer',
      phone: null,
      company_name: null,
      role: 'customer',
      status: 'active',
      password_hash: 'not-used',
      created_at: new Date('2026-12-18T00:00:00.000Z'),
      last_login_at: null,
    };
    const wrongRole = await fetch(`${baseUrl}/admin-only`, { headers: { Cookie: cookie } });
    assert.equal(wrongRole.status, 403);

    row = { ...row, role: 'admin', status: 'suspended' };
    const suspended = await fetch(`${baseUrl}/admin-only`, { headers: { Cookie: cookie } });
    assert.equal(suspended.status, 401);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('expired sessions are rejected by the session lookup before exposing account data', async () => {
  let lookupSql = '';
  const pool = {
    query: async (sql: string) => {
      lookupSql = sql;
      return { rows: [], rowCount: 0 };
    },
  } as unknown as Pool;

  await withAuthServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=expired-session-token` },
    });
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: 'Not authenticated.' });
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.match(lookupSql, /s\.expires_at\s*>\s*now\(\)/);
    assert.match(lookupSql, /s\.revoked_at\s+IS\s+NULL/);
    assert.doesNotMatch(lookupSql, /password_hash/i, 'session lookup must not fetch password hashes');
  }, '127.0.0.8', pool);
});

test('logout revokes only the presented session and clears the browser cookie', async () => {
  const sessionToken = 'logout-test-session-token';
  const expectedTokenHash = hashSessionToken(sessionToken);
  let updateSql = '';
  let updateParams: unknown[] = [];
  const pool = {
    query: async (sql: string, params?: unknown[]) => {
      updateSql = sql;
      updateParams = params || [];
      return { rows: [], rowCount: 1 };
    },
  } as unknown as Pool;

  await withAuthServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=${sessionToken}`,
      },
    });

    assert.equal(response.status, 204);
    assert.match(response.headers.get('set-cookie') || '', /Max-Age=0/);
    assert.match(response.headers.get('set-cookie') || '', /HttpOnly/);
    assert.match(updateSql, /UPDATE user_sessions SET revoked_at = now\(\)/);
    assert.match(updateSql, /revoked_at IS NULL/);
    assert.deepEqual(updateParams, [expectedTokenHash]);
  }, '127.0.0.9', pool);
});

test('auth registration and logout reject untrusted Origin before database access', async () => {
  await withAuthServer(async (baseUrl) => {
    const invalidOrigins = ['https://attacker.example', 'null', `${baseUrl}/unexpected-path`];

    for (const origin of invalidOrigins) {
      const registration = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: origin },
        body: JSON.stringify({
          name: 'Test Customer',
          email: 'customer@example.test',
          phone: '9999999999',
          password: 'a-long-test-password',
        }),
      });
      assert.equal(registration.status, 403);
      assert.equal(registration.headers.get('cache-control'), 'no-store');

      const logout = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Origin: origin },
      });
      assert.equal(logout.status, 403);
      assert.equal(logout.headers.get('cache-control'), 'no-store');
    }
  });
});

test('duplicate customer registration rolls back without creating a session', async () => {
  const statements: string[] = [];
  let releaseCalls = 0;
  const client = {
    query: async (sql: string) => {
      statements.push(sql);
      if (sql.includes('INSERT INTO user_accounts')) return { rows: [], rowCount: 0 };
      return { rows: [], rowCount: 1 };
    },
    release: () => { releaseCalls += 1; },
  };
  const pool = {
    query: async (sql: string) => sql.includes('INSERT INTO rate_limit_counters')
      ? { rows: [{ hit_count: 1 }], rowCount: 1 }
      : { rows: [], rowCount: 0 },
    connect: async () => client,
  } as unknown as Pool;

  await withAuthServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({
        name: 'Existing Customer',
        email: 'existing@example.test',
        phone: '+91 9876543210',
        password: 'a-long-test-password',
      }),
    });

    assert.equal(response.status, 409);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), {
      error: 'An account with this email already exists. Please log in.',
    });
    assert.ok(statements.includes('BEGIN'));
    assert.ok(statements.some((sql) => sql.includes('INSERT INTO user_accounts')));
    assert.ok(statements.includes('ROLLBACK'));
    assert.equal(statements.some((sql) => sql.includes('INSERT INTO user_sessions')), false);
    assert.equal(statements.includes('COMMIT'), false);
    assert.equal(releaseCalls, 1);
  }, '127.0.0.10', pool);
});

test('logout database failure keeps the session cookie intact and returns no-store', async () => {
  const pool = {
    query: async () => { throw new Error('simulated session revocation failure'); },
  } as unknown as Pool;

  await withAuthServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=session-that-could-not-be-revoked`,
      },
    });

    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), {
      error: 'Could not end the session. Please try again.',
    });
    assert.equal(response.headers.get('set-cookie'), null);
  }, '127.0.0.11', pool);
});

test('logout without a session cookie clears stale browser state without querying the database', async () => {
  let databaseCalls = 0;
  const pool = {
    query: async () => {
      databaseCalls += 1;
      throw new Error('database should not be queried without a session cookie');
    },
  } as unknown as Pool;

  await withAuthServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Origin: baseUrl },
    });

    assert.equal(response.status, 204);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.match(response.headers.get('set-cookie') || '', /Max-Age=0/);
    assert.match(response.headers.get('set-cookie') || '', /HttpOnly/);
    assert.equal(databaseCalls, 0);
  }, '127.0.0.12', pool);
});

test('customer registration creates the account and session atomically', async () => {
  const statements: string[] = [];
  const auditInsertValues: unknown[][] = [];
  let releaseCalls = 0;
  const createdAt = new Date('2026-12-22T10:00:00.000Z');
  const user = {
    id: 'customer-registered-1',
    email: 'newcustomer@example.test',
    full_name: 'New Customer',
    phone: '+91 9876543210',
    company_name: null,
    role: 'customer',
    status: 'active',
    password_hash: 'test-password-hash',
    created_at: createdAt,
    last_login_at: null,
  };
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      statements.push(sql);
      if (sql.includes('customer.registered')) auditInsertValues.push(values || []);
      if (sql.includes('INSERT INTO user_accounts')) return { rows: [user], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    },
    release: () => { releaseCalls += 1; },
  };
  const pool = {
    query: async (sql: string) => sql.includes('INSERT INTO rate_limit_counters')
      ? { rows: [{ hit_count: 1 }], rowCount: 1 }
      : { rows: [], rowCount: 0 },
    connect: async () => client,
  } as unknown as Pool;

  await withAuthServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({
        name: '  New Customer  ',
        email: ' NewCustomer@Example.Test ',
        phone: ' +91 9876543210 ',
        password: 'a-long-test-password',
      }),
    });

    assert.equal(response.status, 201);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), {
      user: {
        id: user.id,
        email: user.email,
        name: user.full_name,
        phone: user.phone,
        avatarPreset: 'neutral',
        avatarUrl: '/api/auth/profile/avatar',
        role: 'customer',
        status: 'Active',
        createdAt: '2026-12-22',
      },
    });
    const cookie = response.headers.get('set-cookie') || '';
    assert.match(cookie, new RegExp(`^${SESSION_COOKIE_NAME}=[^;]+; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`));
    assert.ok(statements.indexOf('BEGIN') >= 0);
    assert.ok(statements.some((sql) => sql.includes('INSERT INTO user_accounts')));
    assert.ok(statements.some((sql) => sql.includes('INSERT INTO user_sessions')));
    assert.ok(statements.some((sql) => sql.includes("customer.registered")));
    assert.deepEqual(auditInsertValues, [[user.id, JSON.stringify({ role: 'customer' })]]);
    assert.ok(statements.indexOf('COMMIT') > statements.findIndex((sql) => sql.includes("customer.registered")));
    assert.equal(statements.includes('ROLLBACK'), false);
    assert.equal(releaseCalls, 1);
  }, '127.0.0.13', pool);
});

test('customer registration rolls back the account when session creation fails', async () => {
  const statements: string[] = [];
  let releaseCalls = 0;
  const user = {
    id: 'customer-session-failure',
    email: 'sessionfailure@example.test',
    full_name: 'Session Failure',
    phone: '+91 9876543210',
    company_name: null,
    role: 'customer',
    status: 'active',
    password_hash: 'test-password-hash',
    created_at: new Date('2026-12-22T10:00:00.000Z'),
    last_login_at: null,
  };
  const client = {
    query: async (sql: string) => {
      statements.push(sql);
      if (sql.includes('INSERT INTO user_accounts')) return { rows: [user], rowCount: 1 };
      if (sql.includes('INSERT INTO user_sessions')) throw new Error('simulated session insert failure');
      return { rows: [], rowCount: 1 };
    },
    release: () => { releaseCalls += 1; },
  };
  const pool = {
    query: async (sql: string) => sql.includes('INSERT INTO rate_limit_counters')
      ? { rows: [{ hit_count: 1 }], rowCount: 1 }
      : { rows: [], rowCount: 0 },
    connect: async () => client,
  } as unknown as Pool;

  await withAuthServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({
        name: 'Session Failure',
        email: 'sessionfailure@example.test',
        phone: '+91 9876543210',
        password: 'a-long-test-password',
      }),
    });

    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), {
      error: 'Account registration is temporarily unavailable.',
    });
    assert.ok(statements.includes('BEGIN'));
    assert.ok(statements.some((sql) => sql.includes('INSERT INTO user_accounts')));
    assert.ok(statements.some((sql) => sql.includes('INSERT INTO user_sessions')));
    assert.equal(statements.includes('COMMIT'), false);
    assert.equal(statements.includes('ROLLBACK'), true);
    assert.equal(releaseCalls, 1);
    assert.equal(response.headers.get('set-cookie'), null);
  }, '127.0.0.14', pool);
});

test('customer registration releases its connection when the transaction cannot begin', async () => {
  const statements: string[] = [];
  let releaseCalls = 0;
  const client = {
    query: async (sql: string) => {
      statements.push(sql);
      if (sql === 'BEGIN') throw new Error('simulated transaction begin failure');
      return { rows: [], rowCount: 1 };
    },
    release: () => { releaseCalls += 1; },
  };
  const pool = {
    query: async (sql: string) => sql.includes('INSERT INTO rate_limit_counters')
      ? { rows: [{ hit_count: 1 }], rowCount: 1 }
      : { rows: [], rowCount: 0 },
    connect: async () => client,
  } as unknown as Pool;

  await withAuthServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({
        name: 'Begin Failure',
        email: 'beginfailure@example.test',
        phone: '+91 9876543210',
        password: 'a-long-test-password',
      }),
    });

    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), {
      error: 'Account registration is temporarily unavailable.',
    });
    assert.deepEqual(statements, ['BEGIN', 'ROLLBACK']);
    assert.equal(releaseCalls, 1);
    assert.equal(response.headers.get('set-cookie'), null);
  }, '127.0.0.15', pool);
});

test('customer registration rejects invalid input before rate limiting or database access', async () => {
  let rateLimitQueries = 0;
  let connectionAttempts = 0;
  const pool = {
    query: async () => {
      rateLimitQueries += 1;
      return { rows: [{ hit_count: 1 }], rowCount: 1 };
    },
    connect: async () => {
      connectionAttempts += 1;
      throw new Error('database connection must not be acquired for invalid input');
    },
  } as unknown as Pool;

  await withAuthServer(async (baseUrl) => {
    const invalidRequests: unknown[] = [
      [],
      {
        name: 'Invalid Email',
        email: 'not-an-email',
        phone: '+91 9876543210',
        password: 'a-long-test-password',
      },
      {
        name: 'Short Password',
        email: 'short-password@example.test',
        phone: '+91 9876543210',
        password: 'short',
      },
      {
        name: '',
        email: 'missing-name@example.test',
        phone: '+91 9876543210',
        password: 'a-long-test-password',
      },
      {
        name: 'Oversized Phone',
        email: 'oversized-phone@example.test',
        phone: '9'.repeat(41),
        password: 'a-long-test-password',
      },
      {
        name: 'Oversized Company',
        email: 'oversized-company@example.test',
        phone: '+91 9876543210',
        companyName: 'C'.repeat(161),
        password: 'a-long-test-password',
      },
    ];

    for (const body of invalidRequests) {
      const response = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: baseUrl },
        body: JSON.stringify(body),
      });
      assert.equal(response.status, 400);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.equal(response.headers.get('set-cookie'), null);
    }
    assert.equal(rateLimitQueries, 0);
    assert.equal(connectionAttempts, 0);
  }, '127.0.0.16', pool);
});

test('login rejects malformed input before shared rate-limit database access', async () => {
  let rateLimitQueries = 0;
  const pool = {
    query: async () => {
      rateLimitQueries += 1;
      return { rows: [{ hit_count: 1 }], rowCount: 1 };
    },
    connect: async () => {
      throw new Error('database connection must not be acquired for invalid login input');
    },
  } as unknown as Pool;

  await withAuthServer(async (baseUrl) => {
    const invalidBodies: unknown[] = [
      [],
      {},
      { email: 'not-an-email', password: 'a-very-long-test-password' },
      { email: 'valid@example.test', password: 'short' },
      { email: '', password: 'a-very-long-test-password' },
      { email: 'valid@example.test', password: 'a-very-long-test-password', requiredRole: 'superadmin' },
      { email: 'valid@example.test', password: 'a-very-long-test-password', requiredRole: 42 },
      { email: 'valid@example.test', password: 'a-very-long-test-password', requiredRole: [] },
    ];

    for (const body of invalidBodies) {
      const response = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: baseUrl },
        body: JSON.stringify(body),
      });
      assert.equal(response.status, 400);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.equal(response.headers.get('set-cookie'), null);
    }

    assert.equal(rateLimitQueries, 0, 'malformed login requests must not consume shared rate-limit queries');
  }, '127.0.0.17', pool);
});


test('customer registration rolls back account and session when audit logging fails', async () => {
  const statements: string[] = [];
  let releaseCalls = 0;
  const user = {
    id: 'customer-audit-failure',
    email: 'auditfailure@example.test',
    full_name: 'Audit Failure',
    phone: '+91 9876543210',
    company_name: null,
    role: 'customer',
    status: 'active',
    password_hash: 'test-password-hash',
    created_at: new Date('2026-12-22T10:00:00.000Z'),
    last_login_at: null,
  };
  const client = {
    query: async (sql: string) => {
      statements.push(sql);
      if (sql.includes('INSERT INTO user_accounts')) return { rows: [user], rowCount: 1 };
      if (sql.includes('customer.registered')) throw new Error('simulated audit insert failure');
      return { rows: [], rowCount: 1 };
    },
    release: () => { releaseCalls += 1; },
  };
  const pool = {
    query: async (sql: string) => sql.includes('INSERT INTO rate_limit_counters')
      ? { rows: [{ hit_count: 1 }], rowCount: 1 }
      : { rows: [], rowCount: 0 },
    connect: async () => client,
  } as unknown as Pool;

  await withAuthServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({
        name: 'Audit Failure',
        email: 'auditfailure@example.test',
        phone: '+91 9876543210',
        password: 'a-long-test-password',
      }),
    });

    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), {
      error: 'Account registration is temporarily unavailable.',
    });
    assert.ok(statements.some((sql) => sql.includes('INSERT INTO user_accounts')));
    assert.ok(statements.some((sql) => sql.includes('INSERT INTO user_sessions')));
    assert.ok(statements.some((sql) => sql.includes('customer.registered')));
    assert.ok(statements.includes('ROLLBACK'));
    assert.equal(statements.includes('COMMIT'), false);
    assert.equal(response.headers.get('set-cookie'), null);
    assert.equal(releaseCalls, 1);
  }, '127.0.0.14', pool);
});


test('profile update changes only the authenticated customer account allowlisted fields', async () => {
  const sessionToken = 'profile-update-session-token';
  const originalUser = {
    id: 'b23e4567-e89b-42d3-a456-426614174010',
    email: 'profile@example.test',
    full_name: 'Before Name',
    phone: '+919876543210',
    company_name: 'Before Company',
    avatar_preset: 'neutral',
    role: 'customer',
    status: 'active',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const updatedUser = {
    ...originalUser,
    full_name: 'After Name',
    phone: '+919876543211',
    company_name: 'After Company',
    avatar_preset: 'female',
  };
  const statements: string[] = [];
  const paramsSeen: unknown[][] = [];
  const client = {
    query: async (sql: string, params?: unknown[]) => {
      statements.push(sql);
      paramsSeen.push(params || []);
      if (sql.includes('FROM user_sessions')) return { rows: [originalUser], rowCount: 1 };
      if (sql.includes('information_schema.columns')) return { rows: [{ available: true }], rowCount: 1 };
      if (sql.includes('UPDATE user_accounts')) return { rows: [updatedUser], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => sql.includes('INSERT INTO rate_limit_counters')
      ? { rows: [{ hit_count: 1 }], rowCount: 1 }
      : { rows: [], rowCount: 0 },
    connect: async () => client,
  } as unknown as Pool;

  await withAuthServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=${sessionToken}`,
      },
      body: JSON.stringify({ name: 'After Name', phone: '+91 98765 43211', companyName: 'After Company', avatarPreset: 'female' }),
    });
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.user.name, 'After Name');
    assert.equal(payload.user.phone, '+919876543211');
    assert.equal(payload.user.companyName, 'After Company');
    assert.equal(payload.user.avatarPreset, 'female');
    assert.equal(payload.user.email, originalUser.email);
    assert.equal(payload.user.role, 'customer');
    assert.equal('password_hash' in payload.user, false);
    assert.ok(statements.includes('BEGIN'));
    assert.ok(statements.some((sql) => sql.includes('FOR UPDATE OF u')));
    const updateSql = statements.find((sql) => sql.includes('UPDATE user_accounts')) || '';
    assert.match(updateSql, /SET full_name = \$2, phone = \$3, company_name = \$4/);
    assert.doesNotMatch(updateSql, /role\s*=|email\s*=|password_hash|status\s*=/i);
    const auditSql = statements.find((sql) => sql.includes('account.profile.updated')) || '';
    assert.match(auditSql, /VALUES \(\$1, 'account\.profile\.updated', 'user', \$1::text, \$2\)/);
    assert.ok(statements.includes('COMMIT'));
    assert.equal(statements.includes('ROLLBACK'), false);
    assert.ok(paramsSeen.some((params) => params.includes(originalUser.id)));
  }, '127.0.0.12', pool);
});

test('profile update rejects unknown fields, invalid field types and untrusted origins before account access', async () => {
  let connections = 0;
  const pool = {
    query: async (sql: string) => sql.includes('INSERT INTO rate_limit_counters')
      ? { rows: [{ hit_count: 1 }], rowCount: 1 }
      : { rows: [], rowCount: 0 },
    connect: async () => {
      connections += 1;
      throw new Error('Invalid profile payload must not reach the account database.');
    },
  } as unknown as Pool;

  await withAuthServer(async (baseUrl) => {
    const invalidPayloads = [
      { name: 'Valid Name', role: 'admin' },
      { name: 42 },
      { phone: null },
      { companyName: false },
      { avatarPreset: 'administrator' },
      { phone: '1234567890' },
      {},
    ];
    for (const body of invalidPayloads) {
      const response = await fetch(`${baseUrl}/api/auth/profile`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Origin: baseUrl, Cookie: `${SESSION_COOKIE_NAME}=test-session` },
        body: JSON.stringify(body),
      });
      assert.equal(response.status, 400);
      assert.equal(response.headers.get('cache-control'), 'no-store');
    }
    const badOrigin = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: 'https://attacker.example', Cookie: `${SESSION_COOKIE_NAME}=test-session` },
      body: JSON.stringify({ name: 'Valid Name' }),
    });
    assert.equal(badOrigin.status, 403);
    assert.equal(connections, 0);
  }, '127.0.0.13', pool);
});

test('profile update requires a live session and refuses administrator self-service changes', async () => {
  const adminUser = {
    id: 'c23e4567-e89b-42d3-a456-426614174011',
    email: 'admin@example.test',
    full_name: 'Admin User',
    phone: '+919876543210',
    company_name: null,
    role: 'admin',
    status: 'active',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  let sessionQueries = 0;
  const client = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions')) {
        sessionQueries += 1;
        return { rows: [adminUser], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => sql.includes('INSERT INTO rate_limit_counters')
      ? { rows: [{ hit_count: 1 }], rowCount: 1 }
      : { rows: [], rowCount: 0 },
    connect: async () => client,
  } as unknown as Pool;

  await withAuthServer(async (baseUrl) => {
    const missingSession = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ name: 'Attempted Change' }),
    });
    assert.equal(missingSession.status, 401);

    const adminResponse = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl, Cookie: `${SESSION_COOKIE_NAME}=admin-session` },
      body: JSON.stringify({ name: 'Attempted Change' }),
    });
    assert.equal(adminResponse.status, 403);
    assert.equal(sessionQueries, 1);
  }, '127.0.0.14', pool);
});


test('provider accounts can update their own contact profile through the same authenticated route', async () => {
  const providerUser = {
    id: 'd23e4567-e89b-42d3-a456-426614174012',
    email: 'provider-profile@example.test',
    full_name: 'Provider Before',
    phone: '+919876543210',
    company_name: null,
    avatar_preset: 'neutral',
    role: 'provider',
    status: 'active',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const client = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions')) return { rows: [providerUser], rowCount: 1 };
      if (sql.includes('information_schema.columns')) return { rows: [{ available: true }], rowCount: 1 };
      if (sql.includes('UPDATE user_accounts')) {
        return { rows: [{ ...providerUser, full_name: 'Provider After', avatar_preset: 'male' }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => sql.includes('INSERT INTO rate_limit_counters')
      ? { rows: [{ hit_count: 1 }], rowCount: 1 }
      : { rows: [], rowCount: 0 },
    connect: async () => client,
  } as unknown as Pool;

  await withAuthServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=provider-profile-session`,
      },
      body: JSON.stringify({ name: 'Provider After', avatarPreset: 'male' }),
    });
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.user.name, 'Provider After');
    assert.equal(payload.user.role, 'provider');
    assert.equal(payload.user.avatarPreset, 'male');
    assert.equal(payload.user.email, providerUser.email);
  }, '127.0.0.15', pool);
});
