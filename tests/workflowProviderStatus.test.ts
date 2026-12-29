import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import type { Pool } from 'pg';

import { createWorkflowRouter } from '../src/server/workflowRoutes.ts';
import { SESSION_COOKIE_NAME } from '../src/server/authRoutes.ts';

test('provider cannot update a booking assigned to another provider account', async () => {
  const providerUserId = '423e4567-e89b-42d3-a456-426614174003';
  const otherUserId = '723e4567-e89b-42d3-a456-426614174006';
  const bookingId = '123e4567-e89b-42d3-a456-426614174000';
  const providerId = '823e4567-e89b-42d3-a456-426614174007';
  const statements: string[] = [];
  const providerRow = {
    id: providerUserId,
    email: 'provider@example.test',
    full_name: 'Test Provider',
    phone: '+919876543211',
    company_name: null,
    role: 'provider',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions s')) return { rows: [providerRow], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    },
    connect: async () => ({
      query: async (sql: string) => {
        statements.push(sql);
        if (sql.includes('FROM bookings WHERE id=$1 FOR UPDATE')) {
          return { rows: [{ id: bookingId, status: 'Scheduled', assigned_provider_id: providerId, metadata: {} }], rowCount: 1 };
        }
        if (sql.includes('SELECT user_id FROM service_providers')) return { rows: [{ user_id: otherUserId }], rowCount: 1 };
        if (sql.includes('FROM user_accounts')) return { rows: [{ id: otherUserId }], rowCount: 1 };
        if (sql.includes('FROM service_providers') && sql.includes('FOR UPDATE')) {
          return { rows: [{ id: providerId, display_name: 'Other Provider', user_id: otherUserId }], rowCount: 1 };
        }
        return { rows: [], rowCount: 1 };
      },
      release: () => undefined,
    }),
  } as unknown as Pool;

  const app = express();
  app.use(express.json());
  app.use('/api/workflows', createWorkflowRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const response = await fetch(`${baseUrl}/api/workflows/bookings/${bookingId}/status`, {
      method: 'PATCH',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
        Origin: baseUrl,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'In Progress' }),
    });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), {
      error: 'This booking is not assigned to your active provider account.',
    });
    assert.ok(statements.includes('BEGIN'));
    assert.ok(statements.includes('ROLLBACK'));
    assert.equal(statements.some((sql) => sql.includes('UPDATE bookings SET status=')), false);
    assert.equal(statements.some((sql) => sql.includes('INSERT INTO audit_log')), false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('provider quotation submission uses a synchronous lock and keeps validation retryable', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/components/provider/ProviderPortal.tsx', import.meta.url), 'utf8');
  assert.match(source, /const quoteSubmissionInFlightRef = useRef\(false\)/);
  assert.match(source, /quoteSubmissionInFlightRef\.current \|\| quoteSaving/);
  assert.match(source, /quoteSubmissionInFlightRef\.current = true;\s*setQuoteSaving\(true\)/);
  assert.match(source, /finally \{\s*quoteSubmissionInFlightRef\.current = false;\s*setQuoteSaving\(false\)/);

  const lockIndex = source.indexOf('quoteSubmissionInFlightRef.current = true;');
  const requiredValidationIndexes = [
    source.indexOf('if (!placeOfSupply)'),
    source.indexOf('if (!Number.isFinite(confirmedGstRate)'),
    source.indexOf('if (hasInvalidLineItem)'),
  ];
  assert.ok(lockIndex > 0);
  assert.ok(requiredValidationIndexes.every((index) => index >= 0 && index < lockIndex),
    'place-of-supply, GST-rate and line-item validation must run before locking submission');
  assert.ok(source.indexOf('try {', lockIndex) > lockIndex,
    'the lock must be followed by try/finally so later validation failures release it');
});


test('provider dashboard labels completed booking budgets as estimates', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/components/provider/ProviderPortal.tsx', import.meta.url), 'utf8');
  assert.match(source, /const completedJobBudgetEstimate = myAssignedJobs/);
  assert.ok(source.includes('Completed Job Budget (Estimate)'));
  assert.ok(source.includes('formatINR(completedJobBudgetEstimate)'));
  assert.ok(source.includes('sum of booking budget estimates for completed jobs'));
  assert.ok(source.includes('not verified project revenue, commission or payable earnings'));
});

test('provider booking status submission uses a synchronous lock against rapid duplicate saves', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/components/provider/ProviderPortal.tsx', import.meta.url), 'utf8');

  assert.match(source, /const statusSubmissionInFlightRef = useRef\(false\);/);
  assert.match(source, /if \(!editingBooking \|\| statusSubmissionInFlightRef\.current \|\| statusSaving\) return;/);
  assert.match(source, /statusSubmissionInFlightRef\.current = true;\s*setStatusSaving\(true\);/);
  assert.match(source, /finally \{\s*statusSubmissionInFlightRef\.current = false;\s*setStatusSaving\(false\);/);

  const lockIndex = source.indexOf('statusSubmissionInFlightRef.current = true;');
  assert.ok(lockIndex > 0);
  assert.ok(source.indexOf('try {', lockIndex) > lockIndex,
    'the status lock must be released in finally for successful and failed updates');
});
