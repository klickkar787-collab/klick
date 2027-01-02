import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import type { Pool } from 'pg';

import { OFFICIAL_COMPANY_DETAILS } from '../src/data/companyDetails.ts';
import { createAdminRouter } from '../src/server/adminRoutes.ts';
import { SESSION_COOKIE_NAME } from '../src/server/authRoutes.ts';

const adminId = '223e4567-e89b-42d3-a456-426614174001';

const adminRow = {
  id: adminId,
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

async function withServer(pool: Pool, run: (baseUrl: string) => Promise<void>) {
  const app = express();
  app.use(express.json());
  app.use('/api/admin', createAdminRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start admin test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await run(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

const authHeaders = (baseUrl: string) => ({
  'Content-Type': 'application/json',
  Origin: baseUrl,
  Cookie: `${SESSION_COOKIE_NAME}=test-session`,
});

test('admin settings GET is authenticated, no-store, and strips integration credentials', async () => {
  const stored = structuredClone(OFFICIAL_COMPANY_DETAILS);
  stored.telegram.botToken = 'must-never-be-returned';
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions')) return { rows: [adminRow] };
      if (sql.includes('FROM app_settings')) return { rows: [{ setting_value: stored }] };
      throw new Error('Unexpected query');
    },
  } as unknown as Pool;

  await withServer(pool, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/admin/settings`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session` },
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const payload = await response.json();
    assert.equal(payload.settings.bankAccount.accountNumber, OFFICIAL_COMPANY_DETAILS.bankAccount.accountNumber);
    assert.equal(payload.settings.telegram.botToken, '');
    assert.doesNotMatch(JSON.stringify(payload), /must-never-be-returned/);
  });
});

test('admin settings PUT persists validated settings and audit record atomically without integration tokens', async () => {
  const statements: string[] = [];
  let savedValue: Record<string, unknown> | null = null;
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions')) return { rows: [adminRow] };
      throw new Error('Unexpected pool query');
    },
    connect: async () => ({
      query: async (sql: string, params?: unknown[]) => {
        statements.push(sql.replace(/\\s+/g, ' ').trim());
        if (sql.includes('INSERT INTO app_settings')) {
          savedValue = JSON.parse(String(params?.[1])) as Record<string, unknown>;
        }
        return { rows: [], rowCount: 1 };
      },
      release: () => undefined,
    }),
  } as unknown as Pool;
  const settings = structuredClone(OFFICIAL_COMPANY_DETAILS);
  settings.telegram.botToken = 'never-store-this';

  await withServer(pool, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: authHeaders(baseUrl),
      body: JSON.stringify({ settings }),
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const payload = await response.json();
    assert.equal(payload.settings.telegram.botToken, '');
    assert.ok(savedValue);
    assert.deepEqual((savedValue as any).bankAccount, settings.bankAccount);
    assert.equal((savedValue as any).telegram.botToken, '');
    assert.ok(statements.includes('BEGIN'));
    assert.ok(statements.some((sql) => sql.includes('INSERT INTO app_settings')));
    assert.ok(statements.some((sql) => sql.includes('INSERT INTO audit_log')));
    assert.ok(statements.includes('COMMIT'));
    assert.equal(statements.includes('ROLLBACK'), false);
  });
});

test('admin settings PUT rejects invalid payloads before opening a database transaction', async () => {
  let connectionAttempts = 0;
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions')) return { rows: [adminRow] };
      throw new Error('Unexpected query');
    },
    connect: async () => {
      connectionAttempts += 1;
      throw new Error('Invalid settings must not open a transaction');
    },
  } as unknown as Pool;

  await withServer(pool, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: authHeaders(baseUrl),
      body: JSON.stringify({ settings: { bankAccount: { accountNumber: '1'.repeat(100) } } }),
    });
    assert.equal(response.status, 400);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(connectionAttempts, 0);

    const invalidWhatsAppSettings = structuredClone(OFFICIAL_COMPANY_DETAILS);
    invalidWhatsAppSettings.whatsapp.phoneNumber = 'not-a-number';
    const whatsappResponse = await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: authHeaders(baseUrl),
      body: JSON.stringify({ settings: invalidWhatsAppSettings }),
    });
    assert.equal(whatsappResponse.status, 400);
    assert.equal(whatsappResponse.headers.get('cache-control'), 'no-store');
    assert.equal(connectionAttempts, 0);
  });
});


test('admin settings PUT rolls back when the audit insert fails', async () => {
  const statements: string[] = [];
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions')) return { rows: [adminRow] };
      throw new Error('Unexpected pool query');
    },
    connect: async () => ({
      query: async (sql: string) => {
        const normalized = sql.replace(/\\s+/g, ' ').trim();
        statements.push(normalized);
        if (normalized.includes('INSERT INTO audit_log')) throw new Error('Audit store unavailable');
        return { rows: [], rowCount: 1 };
      },
      release: () => undefined,
    }),
  } as unknown as Pool;

  await withServer(pool, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: authHeaders(baseUrl),
      body: JSON.stringify({ settings: structuredClone(OFFICIAL_COMPANY_DETAILS) }),
    });
    assert.equal(response.status, 503);
    assert.ok(statements.includes('BEGIN'));
    assert.ok(statements.some((sql) => sql.includes('INSERT INTO app_settings')));
    assert.ok(statements.some((sql) => sql.includes('INSERT INTO audit_log')));
    assert.ok(statements.includes('ROLLBACK'));
    assert.equal(statements.includes('COMMIT'), false);
  });
});

test('admin settings GET rejects unauthenticated requests before querying settings', async () => {
  let settingsQueries = 0;
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions')) return { rows: [] };
      if (sql.includes('FROM app_settings')) settingsQueries += 1;
      throw new Error('Unexpected query');
    },
  } as unknown as Pool;

  await withServer(pool, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/admin/settings`);
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(settingsQueries, 0);
  });
});

test('admin database-target diagnostic is authenticated and never returns branch identifiers', async () => {
  const expectedBranch = 'br-falling-thunder-a14kjtu7';
  const previousExpected = process.env.KLICKKAR_EXPECTED_NEON_BRANCH_ID;
  process.env.KLICKKAR_EXPECTED_NEON_BRANCH_ID = expectedBranch;
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions')) return { rows: [adminRow] };
      if (sql.includes("current_setting('neon.branch_id'")) return { rows: [{ branch_id: expectedBranch }] };
      throw new Error('Unexpected query');
    },
  } as unknown as Pool;

  try {
    await withServer(pool, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/admin/system/database-target`, {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session` },
      });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      const body = await response.text();
      assert.deepEqual(JSON.parse(body), {
        status: 'verified',
        expectedBranchConfigured: true,
        connectedToExpectedBranch: true,
      });
      assert.equal(body.includes(expectedBranch), false);
    });
  } finally {
    if (previousExpected === undefined) delete process.env.KLICKKAR_EXPECTED_NEON_BRANCH_ID;
    else process.env.KLICKKAR_EXPECTED_NEON_BRANCH_ID = previousExpected;
  }
});

test('admin database-target diagnostic rejects unauthenticated requests before checking Neon identity', async () => {
  let branchChecks = 0;
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions')) return { rows: [] };
      if (sql.includes("current_setting('neon.branch_id'")) branchChecks += 1;
      throw new Error('Unexpected query');
    },
  } as unknown as Pool;

  await withServer(pool, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/admin/system/database-target`);
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(branchChecks, 0);
  });
});

test('admin database-target diagnostic fails closed for mismatched or unconfigured branches', async () => {
  const previousExpected = process.env.KLICKKAR_EXPECTED_NEON_BRANCH_ID;
  try {
    for (const scenario of [
      { expected: 'br-falling-thunder-a14kjtu7', actual: 'br-other-branch', configured: true },
      { expected: undefined, actual: 'br-falling-thunder-a14kjtu7', configured: false },
      { expected: 'not-a-neon-branch-id', actual: 'br-falling-thunder-a14kjtu7', configured: false },
    ]) {
      if (scenario.expected === undefined) delete process.env.KLICKKAR_EXPECTED_NEON_BRANCH_ID;
      else process.env.KLICKKAR_EXPECTED_NEON_BRANCH_ID = scenario.expected;
      const pool = {
        query: async (sql: string) => {
          if (sql.includes('FROM user_sessions')) return { rows: [adminRow] };
          if (sql.includes("current_setting('neon.branch_id'")) {
            if (!scenario.configured) throw new Error('Branch query must be skipped when configuration is absent');
            return { rows: [{ branch_id: scenario.actual }] };
          }
          throw new Error('Unexpected query');
        },
      } as unknown as Pool;

      await withServer(pool, async (baseUrl) => {
        const response = await fetch(`${baseUrl}/api/admin/system/database-target`, {
          headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session` },
        });
        assert.equal(response.status, 503);
        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.deepEqual(await response.json(), {
          status: 'unverified',
          expectedBranchConfigured: scenario.configured,
          connectedToExpectedBranch: false,
        });
      });
    }
  } finally {
    if (previousExpected === undefined) delete process.env.KLICKKAR_EXPECTED_NEON_BRANCH_ID;
    else process.env.KLICKKAR_EXPECTED_NEON_BRANCH_ID = previousExpected;
  }
});

test('admin database-target diagnostic returns a safe unavailable response on database errors', async () => {
  const previousExpected = process.env.KLICKKAR_EXPECTED_NEON_BRANCH_ID;
  process.env.KLICKKAR_EXPECTED_NEON_BRANCH_ID = 'br-falling-thunder-a14kjtu7';
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions')) return { rows: [adminRow] };
      if (sql.includes("current_setting('neon.branch_id'")) throw new Error('database details must not leak');
      throw new Error('Unexpected query');
    },
  } as unknown as Pool;

  try {
    await withServer(pool, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/admin/system/database-target`, {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session` },
      });
      assert.equal(response.status, 503);
      const body = await response.text();
      assert.deepEqual(JSON.parse(body), { status: 'unavailable' });
      assert.equal(body.includes('database details'), false);
    });
  } finally {
    if (previousExpected === undefined) delete process.env.KLICKKAR_EXPECTED_NEON_BRANCH_ID;
    else process.env.KLICKKAR_EXPECTED_NEON_BRANCH_ID = previousExpected;
  }
});

