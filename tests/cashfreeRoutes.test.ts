import assert from 'node:assert/strict';
import test from 'node:test';
import { createHmac } from 'node:crypto';
import express from 'express';
import { acquireInvoiceCheckoutLock, cashfreeFetch, isVerifiedCashfreePaymentForOrder, cashfreeWebhookShouldRetrySettlement, isCashfreeSettlementConfirmed, cashfreeVerificationStatus, resolvePendingCashfreeOrderAction, createCashfreeRouter, verifyCashfreeWebhookSignature, lockBookingForCashfreeReconciliation, isCashfreeWebhookTimestampFresh, validateCashfreePublicUrl, isCashfreeINROrderAmountSupported } from '../src/server/cashfreeRoutes.ts';
import { createSessionToken, hashSessionToken } from '../src/server/authCrypto.ts';
import { SESSION_COOKIE_NAME } from '../src/server/authRoutes.ts';

test('Cashfree API requests refuse redirects and protect gateway credentials from caller header overrides', async () => {
  const originalFetch = globalThis.fetch;
  let capturedInit: RequestInit | undefined;
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    capturedInit = init;
    return {
      ok: true,
      json: async () => ({ order_id: 'test-order' }),
    } as Response;
  }) as typeof fetch;

  try {
    const result = await cashfreeFetch({
      appId: 'test-app-id',
      secretKey: 'test-secret',
      environment: 'sandbox',
      publicUrl: 'https://staging.example.test',
      baseUrl: 'https://sandbox.cashfree.com/pg',
    }, '/orders/test-order', {
      method: 'GET',
      headers: new Headers({
        'x-client-secret': 'untrusted-override',
        'x-custom-trace': 'trace-123',
        'x-idempotency-key': '123e4567-e89b-42d3-a456-426614174099',
      }),
    });

    const headers = new Headers(capturedInit?.headers);
    assert.deepEqual(result, { order_id: 'test-order' });
    assert.equal(capturedInit?.redirect, 'error');
    assert.equal(headers.get('x-client-id'), 'test-app-id');
    assert.equal(headers.get('x-client-secret'), 'test-secret');
    assert.equal(headers.get('x-api-version'), '2025-01-01');
    assert.equal(headers.get('x-custom-trace'), 'trace-123');
    assert.equal(headers.get('x-idempotency-key'), '123e4567-e89b-42d3-a456-426614174099');
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('Cashfree payment-by-ID verification requires matching order, ID, INR currency, SUCCESS status and exact amounts', () => {
  const payment = {
    cf_payment_id: '123456789012',
    order_id: 'kk_1766000000000_abcdef0123456789',
    payment_status: 'SUCCESS',
    is_captured: true,
    payment_currency: 'INR',
    order_currency: 'INR',
    order_amount: 125.5,
    payment_amount: 125.5,
  };
  const orderId = 'kk_1766000000000_abcdef0123456789';
  assert.equal(isVerifiedCashfreePaymentForOrder(payment, orderId, '123456789012', 125.5), true);
  assert.equal(isVerifiedCashfreePaymentForOrder({ ...payment, cf_payment_id: '999999999999' }, orderId, '123456789012', 125.5), false);
  assert.equal(isVerifiedCashfreePaymentForOrder({ ...payment, order_id: 'another-order' }, orderId, '123456789012', 125.5), false);
  assert.equal(isVerifiedCashfreePaymentForOrder({ ...payment, payment_status: 'PENDING' }, orderId, '123456789012', 125.5), false);
  assert.equal(isVerifiedCashfreePaymentForOrder({ ...payment, payment_currency: 'USD' }, orderId, '123456789012', 125.5), false);
  assert.equal(isVerifiedCashfreePaymentForOrder({ ...payment, order_currency: 'USD' }, orderId, '123456789012', 125.5), false);
  assert.equal(isVerifiedCashfreePaymentForOrder({ ...payment, order_amount: 125.49 }, orderId, '123456789012', 125.5), false);
  assert.equal(isVerifiedCashfreePaymentForOrder({ ...payment, payment_amount: 0 }, orderId, '123456789012', 125.5), false);
  assert.equal(isVerifiedCashfreePaymentForOrder({ ...payment, payment_amount: 130.5 }, orderId, '123456789012', 125.5), true,
    'a separate Cashfree service fee may make payment_amount differ from order_amount');
  assert.equal(isVerifiedCashfreePaymentForOrder({ ...payment, is_captured: false }, orderId, '123456789012', 125.5), false);
  assert.equal(isVerifiedCashfreePaymentForOrder({ ...payment, is_captured: undefined }, orderId, '123456789012', 125.5), false);
  assert.equal(isVerifiedCashfreePaymentForOrder(payment, orderId, 'not-numeric', 125.5), false);
  assert.equal(isVerifiedCashfreePaymentForOrder(payment, orderId, '123456789012', Number.NaN), false);
});

test('Cashfree INR orders enforce the gateway minimum amount before order creation', () => {
  assert.equal(isCashfreeINROrderAmountSupported(0.99), false);
  assert.equal(isCashfreeINROrderAmountSupported(0.01), false);
  assert.equal(isCashfreeINROrderAmountSupported(0), false);
  assert.equal(isCashfreeINROrderAmountSupported(1), true);
  assert.equal(isCashfreeINROrderAmountSupported(1.01), true);
  assert.equal(isCashfreeINROrderAmountSupported(100.25), true);
  assert.equal(isCashfreeINROrderAmountSupported(Number.NaN), false);
  assert.equal(isCashfreeINROrderAmountSupported(Number.POSITIVE_INFINITY), false);
});

test('Cashfree checkout rejects a sub-₹1 outstanding balance before contacting Cashfree', async () => {
  const envKeys = ['CASHFREE_ENABLED', 'CASHFREE_APP_ID', 'CASHFREE_SECRET_KEY', 'CASHFREE_ENV', 'PUBLIC_APP_URL'] as const;
  const previousEnv = new Map(envKeys.map((key) => [key, process.env[key]]));
  process.env.CASHFREE_ENABLED = 'true';
  process.env.CASHFREE_APP_ID = 'sandbox-app-id';
  process.env.CASHFREE_SECRET_KEY = 'sandbox-test-secret';
  process.env.CASHFREE_ENV = 'sandbox';
  process.env.PUBLIC_APP_URL = 'https://klickkar-security-staging.onrender.com';

  const originalFetch = globalThis.fetch;
  const token = createSessionToken();
  const customerId = '123e4567-e89b-42d3-a456-426614174000';
  const invoiceId = '123e4567-e89b-42d3-a456-426614174001';
  const user = {
    id: customerId,
    email: 'customer@example.com',
    full_name: 'Test Customer',
    phone: '9876543210',
    company_name: null,
    role: 'customer',
    status: 'active',
    created_at: new Date(),
    last_login_at: null,
  };
  const statements: string[] = [];
  let gatewayRequests = 0;
  let paymentRowsInserted = false;
  let released = false;

  const client = {
    query: async (sql: string, values?: unknown[]) => {
      statements.push(sql);
      if (sql.includes('pg_try_advisory_lock')) {
        assert.deepEqual(values, ['klickkar:cashfree-checkout:' + invoiceId]);
        return { rows: [{ locked: true }], rowCount: 1 };
      }
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [], rowCount: 1 };
      if (sql.includes('SELECT i.id,i.invoice_number,i.booking_id,i.total,i.customer_user_id')) {
        assert.deepEqual(values, [invoiceId, customerId]);
        return { rows: [{
          id: invoiceId,
          invoice_number: 'KK-INV-STAGING-MINIMUM',
          booking_id: null,
          total: '100.00',
          customer_user_id: customerId,
          status: 'Issued',
          payment_status: 'Partially Paid',
          customer_phone: '9876543210',
        }], rowCount: 1 };
      }
      if (sql.includes('SELECT id,amount,idempotency_key,metadata FROM payment_records')) {
        return { rows: [], rowCount: 0 };
      }
      if (sql.includes('SELECT COALESCE(SUM(amount),0) AS paid')) {
        assert.deepEqual(values, [invoiceId]);
        return { rows: [{ paid: '99.01' }], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO payment_records')) {
        paymentRowsInserted = true;
        throw new Error('Sub-minimum checkout must not insert a payment row.');
      }
      if (sql.includes('pg_advisory_unlock')) {
        assert.deepEqual(values, ['klickkar:cashfree-checkout:' + invoiceId]);
        return { rows: [{ pg_advisory_unlock: true }], rowCount: 1 };
      }
      throw new Error('Unexpected database query in sub-minimum Cashfree checkout test: ' + sql);
    },
    release: () => { released = true; },
  };

  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      if (sql.includes('FROM user_sessions s')) {
        assert.equal(values?.[0], hashSessionToken(token));
        return { rows: [user], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO rate_limit_counters')) return { rows: [{ hit_count: 1 }], rowCount: 1 };
      throw new Error('Unexpected pool query in sub-minimum Cashfree checkout test: ' + sql);
    },
    connect: async () => client,
  } as any;

  globalThis.fetch = (async () => {
    gatewayRequests += 1;
    throw new Error('Cashfree must not be contacted for an order below INR 1.00.');
  }) as typeof fetch;

  const app = express();
  app.use(express.json());
  app.use('/api/cashfree', createCashfreeRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start sub-minimum Cashfree checkout test server');
  const origin = 'http://127.0.0.1:' + address.port;

  try {
    const response = await originalFetch(origin + '/api/cashfree/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: origin,
        Cookie: SESSION_COOKIE_NAME + '=' + token,
      },
      body: JSON.stringify({ invoiceId }),
    });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), {
      error: 'Cashfree online checkout requires a minimum outstanding INR balance of ₹1.00. Please contact KlickKar support for assistance.',
    });
    assert.equal(gatewayRequests, 0, 'the gateway must not be contacted for a sub-minimum balance');
    assert.equal(paymentRowsInserted, false, 'a sub-minimum checkout must not create a payment row');
    assert.ok(statements.includes('ROLLBACK'), 'the invoice transaction must be rolled back');
    assert.ok(statements.some((sql) => sql.includes('pg_advisory_unlock')));
    assert.equal(released, true, 'the invoice advisory-lock connection must be released');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    globalThis.fetch = originalFetch;
    for (const key of envKeys) {
      const value = previousEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});


test('Cashfree webhook signature verifies timestamp plus exact raw body', () => {
  const secret = 'sandbox-test-secret';
  const timestamp = '1766000000000';
  const rawBody = Buffer.from('{"type":"PAYMENT_SUCCESS_WEBHOOK","data":{"order":{"order_id":"kk_1766000000000_abcdef0123456789"}}}');
  const signature = createHmac('sha256', secret).update(timestamp).update(rawBody).digest('base64');
  assert.equal(verifyCashfreeWebhookSignature(signature, timestamp, rawBody, secret), true);
  assert.equal(verifyCashfreeWebhookSignature(signature, timestamp, Buffer.from(rawBody.toString() + ' '), secret), false);
  assert.equal(verifyCashfreeWebhookSignature(signature, 'bad-timestamp', rawBody, secret), false);
  assert.equal(verifyCashfreeWebhookSignature(`${signature}!`, timestamp, rawBody, secret), false, 'trailing invalid characters are rejected');
  assert.equal(verifyCashfreeWebhookSignature(` ${signature}`, timestamp, rawBody, secret), false, 'non-canonical whitespace is rejected');
  assert.equal(verifyCashfreeWebhookSignature('invalid', timestamp, rawBody, secret), false);
});

test('Cashfree webhook signature rejects empty or malformed inputs', () => {
  assert.equal(verifyCashfreeWebhookSignature('', '1766000000000', Buffer.from('{}'), 'secret'), false);
  assert.equal(verifyCashfreeWebhookSignature('abc', '1766000000000', Buffer.from('{}'), 'secret'), false);
  assert.equal(verifyCashfreeWebhookSignature('abc', '1766000000000', Buffer.alloc(0), 'secret'), false);
});

test('Cashfree routes remain disabled when no database is configured', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/cashfree', createCashfreeRouter(null));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start Cashfree test server');
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/cashfree/orders`, { method: 'POST' });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('Cashfree verification is POST-only and rejects requests without a same-origin header', async () => {
  const pool = { query: async () => ({ rows: [] }) } as any;
  const app = express();
  app.use(express.json());
  app.use('/api/cashfree', createCashfreeRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start Cashfree test server');
  const base = `http://127.0.0.1:${address.port}/api/cashfree/verify/kk_1766000000000_abcdef0123456789`;
  try {
    const legacyGet = await fetch(base, { redirect: 'manual' });
    assert.equal(legacyGet.status, 404, 'state-changing verification must not be exposed as GET');
    const missingOrigin = await fetch(base, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
    });
    assert.equal(missingOrigin.status, 403, 'verification requires a same-origin request');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('invoice checkout lock acquires, unlocks and releases its dedicated session', async () => {
  const calls: Array<{ sql: string; values?: unknown[] }> = [];
  let released = false;
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      calls.push({ sql, values });
      return { rows: [{ locked: true }] };
    },
    release: () => { released = true; },
  };
  const pool = { connect: async () => client } as any;
  const lock = await acquireInvoiceCheckoutLock(pool, 'invoice-123');
  assert.equal(typeof lock?.release, 'function');
  assert.equal(lock?.client, client);
  assert.match(calls[0].sql, /pg_try_advisory_lock/);
  assert.deepEqual(calls[0].values, ['klickkar:cashfree-checkout:invoice-123']);
  await lock!.release();
  assert.match(calls[1].sql, /pg_advisory_unlock/);
  assert.equal(released, true);
  await lock!.release();
  assert.equal(calls.length, 2, 'unlock is idempotent');
});

test('invoice checkout lock returns null and releases session when another checkout owns it', async () => {
  let released = false;
  const client = {
    query: async () => ({ rows: [{ locked: false }] }),
    release: () => { released = true; },
  };
  const pool = { connect: async () => client } as any;
  const lock = await acquireInvoiceCheckoutLock(pool, 'invoice-456');
  assert.equal(lock, null);
  assert.equal(released, true);
});

test('pending Cashfree checkout metadata never silently starts a duplicate order', () => {
  assert.equal(resolvePendingCashfreeOrderAction('', 'session-1', 'ACTIVE'), 'missing_order');
  assert.equal(resolvePendingCashfreeOrderAction('order-1', 'session-1', 'PAID', 'order-1', 'INR', 125.50, 125.50), 'settle');
  assert.equal(resolvePendingCashfreeOrderAction('order-1', 'session-1', 'PAID', 'order-other', 'INR', 125.50, 125.50), 'reconcile');
  assert.equal(resolvePendingCashfreeOrderAction('order-1', 'session-1', 'PAID', 'order-1', 'USD', 125.50, 125.50), 'reconcile');
  assert.equal(resolvePendingCashfreeOrderAction('order-1', 'session-1', 'PAID', 'order-1', 'INR', 125.51, 125.50), 'reconcile');
  assert.equal(resolvePendingCashfreeOrderAction('order-1', 'session-1', 'ACTIVE', 'order-1', 'INR', 125.50, 125.50), 'reuse');
  assert.equal(resolvePendingCashfreeOrderAction('order-1', 'session-1', 'ACTIVE', 'order-other', 'INR', 125.50, 125.50), 'reconcile');
  assert.equal(resolvePendingCashfreeOrderAction('order-1', 'session-1', 'ACTIVE', 'order-1', 'USD', 125.50, 125.50), 'reconcile');
  assert.equal(resolvePendingCashfreeOrderAction('order-1', 'session-1', 'ACTIVE', 'order-1', 'INR', 125.51, 125.50), 'reconcile');
  assert.equal(resolvePendingCashfreeOrderAction('order-1', 'session-1', 'ACTIVE'), 'reconcile');
  assert.equal(resolvePendingCashfreeOrderAction('order-1', '', 'ACTIVE', 'order-1', 'INR', 125.50, 125.50), 'reconcile');
  assert.equal(resolvePendingCashfreeOrderAction('order-1', 'session-1', 'EXPIRED'), 'reconcile',
    'an expired order can still settle during the payment-attempt TTL');
  assert.equal(resolvePendingCashfreeOrderAction('order-1', 'session-1', 'TERMINATION_REQUESTED'), 'reconcile',
    'a termination request is not a confirmed terminal state');
  assert.equal(resolvePendingCashfreeOrderAction('order-1', 'session-1', 'TERMINATED', 'order-1', 'INR', 125.50, 125.50), 'expired',
    'a confirmed terminal order with matching identity and amount can be closed');
  assert.equal(resolvePendingCashfreeOrderAction('order-1', 'session-1', 'TERMINATED', 'other-order', 'INR', 125.50, 125.50), 'reconcile',
    'a terminal response for a different order must not unlock another attempt');
  assert.equal(resolvePendingCashfreeOrderAction('order-1', 'session-1', 'TERMINATED', 'order-1', 'USD', 125.50, 125.50), 'reconcile',
    'a terminal response in a different currency must not unlock another attempt');
  assert.equal(resolvePendingCashfreeOrderAction('order-1', 'session-1', 'TERMINATED', 'order-1', 'INR', 125.51, 125.50), 'reconcile',
    'a terminal response with a mismatched amount must not unlock another attempt');
  assert.equal(resolvePendingCashfreeOrderAction('order-1', null, 'TERMINATED'), 'reconcile',
    'terminal status without a verified order identity must remain on hold');
  assert.equal(resolvePendingCashfreeOrderAction('order-1', null, 'UNKNOWN_STATUS'), 'reconcile',
    'unknown gateway states must not unlock another payment attempt');
});

test('Cashfree checkout is only reported complete after verified settlement', () => {
  assert.equal(isCashfreeSettlementConfirmed('paid'), true);
  assert.equal(isCashfreeSettlementConfirmed('already_paid'), true);
  assert.equal(isCashfreeSettlementConfirmed('not_paid'), false);
  assert.equal(isCashfreeSettlementConfirmed('invalid_amount'), false);
  assert.equal(isCashfreeSettlementConfirmed('not_found'), false);
  assert.equal(isCashfreeSettlementConfirmed('amount_mismatch'), false);
  assert.equal(isCashfreeSettlementConfirmed('balance_mismatch'), false);
});

test('Cashfree verification only reports pending for an active unpaid order', () => {
  assert.equal(cashfreeVerificationStatus('paid', 'PAID'), 'Paid');
  assert.equal(cashfreeVerificationStatus('already_paid', 'ACTIVE'), 'Paid');
  assert.equal(cashfreeVerificationStatus('not_paid', 'ACTIVE'), 'Pending');
  assert.equal(cashfreeVerificationStatus('amount_mismatch', 'ACTIVE'), 'Unverified');
  assert.equal(cashfreeVerificationStatus('balance_mismatch', 'ACTIVE'), 'Unverified');
  assert.equal(cashfreeVerificationStatus('not_found', 'ACTIVE'), 'Unverified');
  assert.equal(cashfreeVerificationStatus('not_paid', 'EXPIRED'), 'Unverified');
});

test('Cashfree webhook settlement retries every non-settled or invalid gateway result', () => {
  for (const kind of ['not_paid', 'invalid_amount', 'not_found', 'amount_mismatch', 'balance_mismatch', 'unexpected']) {
    assert.equal(cashfreeWebhookShouldRetrySettlement(kind), true, kind);
  }
  assert.equal(cashfreeWebhookShouldRetrySettlement('paid'), false);
  assert.equal(cashfreeWebhookShouldRetrySettlement('already_paid'), false);
  assert.equal(cashfreeWebhookShouldRetrySettlement('duplicate_payment'), false,
    'a distinct successful payment ID is acknowledged only after it is durably recorded');
});


test('Cashfree reconciliation locks the booking before recalculating aggregate totals', async () => {
  const calls: Array<{ sql: string; values?: unknown[] }> = [];
  const client = { query: async (sql: string, values?: unknown[]) => { calls.push({ sql, values }); return { rows: [] }; } } as any;
  await lockBookingForCashfreeReconciliation(client, '123e4567-e89b-42d3-a456-426614174000');
  assert.match(calls[0].sql, /FROM bookings WHERE id=\$1 FOR UPDATE/);
  assert.deepEqual(calls[0].values, ['123e4567-e89b-42d3-a456-426614174000']);
});

test('Cashfree webhook timestamps must be recent and cannot be far in the future', () => {
  const now = 1_766_000_000_000;
  assert.equal(isCashfreeWebhookTimestampFresh(String(now), now), true);
  assert.equal(isCashfreeWebhookTimestampFresh(String(now - 5 * 60 * 1000), now), true);
  assert.equal(isCashfreeWebhookTimestampFresh(String(now - 5 * 60 * 1000 - 1), now), false);
  assert.equal(isCashfreeWebhookTimestampFresh(String(now + 60 * 1000), now), true);
  assert.equal(isCashfreeWebhookTimestampFresh(String(now + 60 * 1000 + 1), now), false);
  assert.equal(isCashfreeWebhookTimestampFresh(String(Math.floor(now / 1000)), now), true, '10-digit epoch seconds are supported');
  assert.equal(isCashfreeWebhookTimestampFresh('not-a-timestamp', now), false);
});

test('Cashfree checkout requires a trusted HTTPS public application URL', () => {
  assert.equal(validateCashfreePublicUrl('https://klickkar-security-staging.onrender.com', 'sandbox'),
    'https://klickkar-security-staging.onrender.com');
  assert.equal(validateCashfreePublicUrl('https://untrusted.example', 'sandbox'), null);
  assert.equal(validateCashfreePublicUrl('https://another-service.onrender.com', 'sandbox'), null);
  assert.equal(validateCashfreePublicUrl('https://www.klickkar.com', 'production'), 'https://www.klickkar.com');
  assert.equal(validateCashfreePublicUrl('http://klickkar-security-staging.onrender.com', 'sandbox'), null);
  assert.equal(validateCashfreePublicUrl('https://attacker.example', 'production'), null);
  assert.equal(validateCashfreePublicUrl('https://user:pass@www.klickkar.com', 'production'), null);
  assert.equal(validateCashfreePublicUrl('https://www.klickkar.com/path', 'production'), null);
  assert.equal(validateCashfreePublicUrl('https://www.klickkar.com?next=/admin', 'production'), null);
  assert.equal(validateCashfreePublicUrl('https://www.klickkar.com#fragment', 'production'), null);
  assert.equal(validateCashfreePublicUrl('https://www.klickkar.com:8443', 'production'), null);
  assert.equal(validateCashfreePublicUrl('https://klickkar-security-staging.onrender.com.evil.example', 'sandbox'), null);
  assert.equal(validateCashfreePublicUrl('https://klickkar-security-staging.onrender.com/path', 'sandbox'), null);
  assert.equal(validateCashfreePublicUrl('https://www.klickkar.com', 'staging'), null);
  assert.equal(validateCashfreePublicUrl(' https://klickkar-security-staging.onrender.com', 'sandbox'), null);
  assert.equal(validateCashfreePublicUrl('https://klickkar-security-staging.onrender.com ', 'sandbox'), null);
  assert.equal(validateCashfreePublicUrl('', 'sandbox'), null);
});


test('invoice checkout lock releases its database session when lock acquisition fails', async () => {
  let released = false;
  const client = {
    query: async () => { throw new Error('database lock query failed'); },
    release: () => { released = true; },
  };
  const pool = { connect: async () => client } as any;

  await assert.rejects(
    acquireInvoiceCheckoutLock(pool, 'invoice-error'),
    /database lock query failed/,
  );
  assert.equal(released, true, 'a failed lock attempt must not leak a pooled connection');
});


test('Cashfree webhook rejects an invalid signature before database or gateway access', async () => {
  const envKeys = ['CASHFREE_ENABLED', 'CASHFREE_APP_ID', 'CASHFREE_SECRET_KEY', 'CASHFREE_ENV', 'PUBLIC_APP_URL'] as const;
  const previous = new Map(envKeys.map((key) => [key, process.env[key]]));
  process.env.CASHFREE_ENABLED = 'true';
  process.env.CASHFREE_APP_ID = 'sandbox-app-id';
  process.env.CASHFREE_SECRET_KEY = 'sandbox-test-secret';
  process.env.CASHFREE_ENV = 'sandbox';
  process.env.PUBLIC_APP_URL = 'https://klickkar-security-staging.onrender.com';

  let databaseCalls = 0;
  const pool = { query: async () => { databaseCalls += 1; return { rows: [] }; } } as any;
  const app = express();
  app.use(express.json({
    verify: (req, _res, buffer) => { (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buffer); },
  }));
  app.use('/api/cashfree', createCashfreeRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start Cashfree webhook test server');

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/cashfree/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': String(Date.now()),
        'x-webhook-signature': 'invalid-signature',
      },
      body: JSON.stringify({
        type: 'PAYMENT_SUCCESS_WEBHOOK',
        data: {
          order: { order_id: 'kk_1766000000000_abcdef0123456789' },
          payment: { payment_status: 'SUCCESS' },
        },
      }),
    });
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: 'Invalid webhook signature.' });
    assert.equal(databaseCalls, 0, 'untrusted webhooks must not reach database settlement');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    for (const key of envKeys) {
      const value = previous.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});


test('Cashfree checkout rejects invalid invoice input before shared rate-limit database access', async () => {
  const token = createSessionToken();
  const user = {
    id: '123e4567-e89b-42d3-a456-426614174000',
    email: 'customer@example.com',
    full_name: 'Test Customer',
    phone: '9876543210',
    company_name: null,
    role: 'customer',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date(),
    last_login_at: null,
  };
  let rateLimitQueries = 0;
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      if (sql.includes('FROM user_sessions s')) {
        assert.equal(values?.[0], hashSessionToken(token));
        return { rows: [user] };
      }
      if (sql.includes('INSERT INTO rate_limit_counters')) {
        rateLimitQueries += 1;
        return { rows: [{ hit_count: 1 }] };
      }
      throw new Error('Unexpected database query in invalid checkout test');
    },
  } as any;
  const app = express();
  app.use(express.json());
  app.use('/api/cashfree', createCashfreeRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start Cashfree test server');
  const origin = `http://127.0.0.1:${address.port}`;
  try {
    const response = await fetch(`${origin}/api/cashfree/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: origin,
        Cookie: `${SESSION_COOKIE_NAME}=${token}`,
      },
      body: JSON.stringify({ invoiceId: 'not-a-uuid' }),
    });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: 'A valid invoice is required.' });
    assert.equal(rateLimitQueries, 0, 'invalid invoice input must not consume a shared rate-limit query');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('Cashfree verification rejects malformed order references before shared rate-limit database access', async () => {
  const token = createSessionToken();
  const user = {
    id: '123e4567-e89b-42d3-a456-426614174000',
    email: 'customer@example.com',
    full_name: 'Test Customer',
    phone: '9876543210',
    company_name: null,
    role: 'customer',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date(),
    last_login_at: null,
  };
  let rateLimitQueries = 0;
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      if (sql.includes('FROM user_sessions s')) {
        assert.equal(values?.[0], hashSessionToken(token));
        return { rows: [user] };
      }
      if (sql.includes('INSERT INTO rate_limit_counters')) {
        rateLimitQueries += 1;
        return { rows: [{ hit_count: 1 }] };
      }
      throw new Error('Unexpected database query in invalid verification test');
    },
  } as any;
  const app = express();
  app.use(express.json());
  app.use('/api/cashfree', createCashfreeRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start Cashfree test server');
  const origin = `http://127.0.0.1:${address.port}`;
  try {
    const response = await fetch(`${origin}/api/cashfree/verify/not-a-valid-order`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: origin,
        Cookie: `${SESSION_COOKIE_NAME}=${token}`,
      },
      body: '{}',
    });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: 'Invalid payment order reference.' });
    assert.equal(rateLimitQueries, 0, 'malformed order references must not consume a shared rate-limit query');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('Cashfree checkout creation and verification are protected by shared rate limits', async () => {
  const token = createSessionToken();
  const rateLimitBuckets: string[] = [];
  const user = {
    id: '123e4567-e89b-42d3-a456-426614174000',
    email: 'customer@example.com',
    full_name: 'Test Customer',
    phone: '9876543210',
    company_name: null,
    role: 'customer',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date(),
    last_login_at: null,
  };
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      if (sql.includes('FROM user_sessions s')) {
        assert.equal(values?.[0], hashSessionToken(token));
        return { rows: [user] };
      }
      if (sql.includes('INSERT INTO rate_limit_counters')) {
        rateLimitBuckets.push(String(values?.[0]));
        return { rows: [{ hit_count: 999 }] };
      }
      throw new Error('Unexpected database query in rate-limit test');
    },
  } as any;

  const app = express();
  app.use(express.json());
  app.use('/api/cashfree', createCashfreeRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start Cashfree test server');
  const origin = `http://127.0.0.1:${address.port}`;
  const headers = {
    'Content-Type': 'application/json',
    Origin: origin,
    Cookie: `${SESSION_COOKIE_NAME}=${token}`,
  };

  try {
    const checkout = await fetch(`${origin}/api/cashfree/orders`, {
      method: 'POST', headers, body: JSON.stringify({ invoiceId: '123e4567-e89b-42d3-a456-426614174000' }),
    });
    assert.equal(checkout.status, 429);
    assert.deepEqual(await checkout.json(), {
      error: 'Too many checkout attempts. Please try again later.',
    });

    const verification = await fetch(
      `${origin}/api/cashfree/verify/kk_1766000000000_abcdef0123456789`,
      { method: 'POST', headers, body: '{}', },
    );
    assert.equal(verification.status, 429);
    assert.deepEqual(await verification.json(), {
      error: 'Too many payment verification requests. Please try again later.',
    });
    assert.deepEqual(rateLimitBuckets, ['cashfree:orders', 'cashfree:verify']);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('Cashfree verification hides another customer account payment order', async () => {
  const token = createSessionToken();
  const customerId = '123e4567-e89b-42d3-a456-426614174000';
  const user = {
    id: customerId,
    email: 'customer@example.com',
    full_name: 'Test Customer',
    phone: '9876543210',
    company_name: null,
    role: 'customer',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date(),
    last_login_at: null,
  };
  const queries: string[] = [];
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      queries.push(sql);
      if (sql.includes('FROM user_sessions s')) {
        assert.equal(values?.[0], hashSessionToken(token));
        return { rows: [user], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO rate_limit_counters')) return { rows: [{ hit_count: 1 }], rowCount: 1 };
      if (sql.includes("p.metadata->>'cashfreeOrderId'")) {
        assert.deepEqual(values, ['kk_1766000000000_abcdef0123456789', customerId]);
        return { rows: [], rowCount: 0 };
      }
      throw new Error('Unexpected database query in account isolation test');
    },
  } as any;
  const app = express();
  app.use(express.json());
  app.use('/api/cashfree', createCashfreeRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start Cashfree test server');
  const origin = `http://127.0.0.1:${address.port}`;

  try {
    const response = await fetch(
      `${origin}/api/cashfree/verify/kk_1766000000000_abcdef0123456789`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: origin,
          Cookie: `${SESSION_COOKIE_NAME}=${token}`,
        },
        body: '{}',
      },
    );
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: 'Payment order not found for this account.' });
    assert.equal(queries.some((sql) => sql.includes('FROM payment_records p JOIN invoices i')), true);
    assert.equal(queries.some((sql) => sql.includes('UPDATE payment_records')), false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('Cashfree verification settles a gateway-confirmed paid order before returning Paid', async () => {
  const envKeys = ['CASHFREE_ENABLED', 'CASHFREE_APP_ID', 'CASHFREE_SECRET_KEY', 'CASHFREE_ENV', 'PUBLIC_APP_URL'] as const;
  const previousEnv = new Map(envKeys.map((key) => [key, process.env[key]]));
  process.env.CASHFREE_ENABLED = 'true';
  process.env.CASHFREE_APP_ID = 'sandbox-app-id';
  process.env.CASHFREE_SECRET_KEY = 'sandbox-test-secret';
  process.env.CASHFREE_ENV = 'sandbox';
  process.env.PUBLIC_APP_URL = 'https://klickkar-security-staging.onrender.com';

  const originalFetch = globalThis.fetch;
  const token = createSessionToken();
  const customerId = '123e4567-e89b-42d3-a456-426614174000';
  const orderId = 'kk_1766000000000_abcdef0123456789';
  const user = {
    id: customerId,
    email: 'customer@example.com',
    full_name: 'Test Customer',
    phone: '9876543210',
    company_name: null,
    role: 'customer',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date(),
    last_login_at: null,
  };
  const gatewayOrder = {
    order_id: orderId,
    order_status: 'PAID',
    order_currency: 'INR',
    order_amount: 125.5,
  };
  let gatewayVerified = false;
  let released = false;
  const transaction: string[] = [];
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      transaction.push(sql);
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('SELECT p.id,p.invoice_id,p.booking_id,p.amount,p.status,p.metadata,i.total,i.payment_status')) {
        assert.deepEqual(values, [orderId]);
        return { rows: [{
          id: 'payment-record-id',
          invoice_id: 'invoice-id',
          booking_id: null,
          amount: '125.50',
          status: 'Pending',
          metadata: { cashfreeOrderId: orderId },
          total: '125.50',
          payment_status: 'Unpaid',
        }] };
      }
      if (sql.includes('SELECT COALESCE(SUM(amount),0) AS paid')) return { rows: [{ paid: '0.00' }] };
      if (sql.includes('UPDATE payment_records') || sql.includes('UPDATE invoices') || sql.includes('INSERT INTO audit_log')) {
        assert.equal(gatewayVerified, true, 'database settlement must follow gateway verification');
        return { rows: [], rowCount: 1 };
      }
      throw new Error(`Unexpected settlement query: ${sql}`);
    },
    release: () => { released = true; },
  };
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      if (sql.includes('FROM user_sessions s')) {
        assert.equal(values?.[0], hashSessionToken(token));
        return { rows: [user], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO rate_limit_counters')) return { rows: [{ hit_count: 1 }], rowCount: 1 };
      if (sql.includes("p.metadata->>'cashfreeOrderId'")) {
        assert.deepEqual(values, [orderId, customerId]);
        return { rows: [{ id: 'payment-record-id' }], rowCount: 1 };
      }
      throw new Error(`Unexpected verification query: ${sql}`);
    },
    connect: async () => client,
  } as any;

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('https://sandbox.cashfree.com/pg/orders/')) {
      assert.equal(init?.method, 'GET');
      assert.equal(init?.redirect, 'error');
      gatewayVerified = true;
      return { ok: true, json: async () => gatewayOrder } as Response;
    }
    return originalFetch(input, init);
  }) as typeof fetch;

  const app = express();
  app.use(express.json());
  app.use('/api/cashfree', createCashfreeRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start Cashfree verification server');
  const origin = `http://127.0.0.1:${address.port}`;

  try {
    const response = await originalFetch(`${origin}/api/cashfree/verify/${orderId}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: origin,
        Cookie: `${SESSION_COOKIE_NAME}=${token}`,
      },
      body: '{}',
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { orderId, status: 'Paid', verification: 'paid' });
    assert.equal(gatewayVerified, true);
    assert.equal(released, true, 'settlement transaction connection must be released');
    assert.ok(transaction.includes('BEGIN'));
    assert.ok(transaction.some((sql) => sql.includes("UPDATE payment_records SET status='Paid'")));
    assert.ok(transaction.some((sql) => sql.includes('UPDATE invoices SET payment_status=$2')));
    assert.ok(transaction.some((sql) => sql.includes('INSERT INTO audit_log')));
    assert.equal(transaction.at(-1), 'COMMIT');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    globalThis.fetch = originalFetch;
    for (const key of envKeys) {
      const value = previousEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});


test('Cashfree verification refuses a PAID gateway order when its amount differs by one paisa', async () => {
  const envKeys = ['CASHFREE_ENABLED', 'CASHFREE_APP_ID', 'CASHFREE_SECRET_KEY', 'CASHFREE_ENV', 'PUBLIC_APP_URL'] as const;
  const previousEnv = new Map(envKeys.map((key) => [key, process.env[key]]));
  process.env.CASHFREE_ENABLED = 'true';
  process.env.CASHFREE_APP_ID = 'sandbox-app-id';
  process.env.CASHFREE_SECRET_KEY = 'sandbox-test-secret';
  process.env.CASHFREE_ENV = 'sandbox';
  process.env.PUBLIC_APP_URL = 'https://klickkar-security-staging.onrender.com';

  const originalFetch = globalThis.fetch;
  const token = createSessionToken();
  const customerId = '123e4567-e89b-42d3-a456-426614174000';
  const orderId = 'kk_1766000000000_abcdef0123456789';
  const user = {
    id: customerId, email: 'customer@example.com', full_name: 'Test Customer', phone: '9876543210',
    company_name: null, role: 'customer', status: 'active', password_hash: 'not-used',
    created_at: new Date(), last_login_at: null,
  };
  const transaction: string[] = [];
  let released = false;
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      transaction.push(sql);
      if (sql === 'BEGIN' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('SELECT p.id,p.invoice_id,p.booking_id,p.amount,p.status,p.metadata,i.total,i.payment_status')) {
        assert.deepEqual(values, [orderId]);
        return { rows: [{
          id: 'payment-record-id', invoice_id: 'invoice-id', booking_id: null,
          amount: '125.50', status: 'Pending', metadata: { cashfreeOrderId: orderId },
          total: '125.50', payment_status: 'Unpaid',
        }] };
      }
      if (sql.startsWith('UPDATE ') || sql.startsWith('INSERT INTO audit_log')) {
        throw new Error('A mismatched gateway amount must never mutate payment or invoice records.');
      }
      throw new Error(`Unexpected mismatch settlement query: ${sql}`);
    },
    release: () => { released = true; },
  };
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      if (sql.includes('FROM user_sessions s')) return { rows: [user], rowCount: 1 };
      if (sql.includes('INSERT INTO rate_limit_counters')) return { rows: [{ hit_count: 1 }], rowCount: 1 };
      if (sql.includes("p.metadata->>'cashfreeOrderId'")) {
        assert.deepEqual(values, [orderId, customerId]);
        return { rows: [{ id: 'payment-record-id' }], rowCount: 1 };
      }
      throw new Error(`Unexpected mismatch verification query: ${sql}`);
    },
    connect: async () => client,
  } as any;

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    if (String(input).startsWith('https://sandbox.cashfree.com/pg/orders/')) {
      assert.equal(init?.method, 'GET');
      return {
        ok: true,
        json: async () => ({
          order_id: orderId, order_status: 'PAID', order_currency: 'INR', order_amount: 125.49,
        }),
      } as Response;
    }
    return originalFetch(input, init);
  }) as typeof fetch;

  const app = express();
  app.use(express.json());
  app.use('/api/cashfree', createCashfreeRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start Cashfree mismatch test server');
  const origin = `http://127.0.0.1:${address.port}`;

  try {
    const response = await originalFetch(`${origin}/api/cashfree/verify/${orderId}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: origin,
        Cookie: `${SESSION_COOKIE_NAME}=${token}`,
      },
      body: '{}',
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      orderId, status: 'Unverified', verification: 'amount_mismatch',
    });
    assert.ok(transaction.includes('BEGIN'));
    assert.ok(transaction.includes('ROLLBACK'));
    assert.equal(transaction.some((sql) => sql === 'COMMIT'), false);
    assert.equal(transaction.some((sql) => sql.startsWith('UPDATE ')), false);
    assert.equal(transaction.some((sql) => sql.startsWith('INSERT INTO audit_log')), false);
    assert.equal(released, true);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    globalThis.fetch = originalFetch;
    for (const key of envKeys) {
      const value = previousEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});


test('Cashfree verification refuses a gateway-paid amount that exceeds the remaining invoice balance', async () => {
  const envKeys = ['CASHFREE_ENABLED', 'CASHFREE_APP_ID', 'CASHFREE_SECRET_KEY', 'CASHFREE_ENV', 'PUBLIC_APP_URL'] as const;
  const previousEnv = new Map(envKeys.map((key) => [key, process.env[key]]));
  process.env.CASHFREE_ENABLED = 'true';
  process.env.CASHFREE_APP_ID = 'sandbox-app-id';
  process.env.CASHFREE_SECRET_KEY = 'sandbox-test-secret';
  process.env.CASHFREE_ENV = 'sandbox';
  process.env.PUBLIC_APP_URL = 'https://klickkar-security-staging.onrender.com';

  const originalFetch = globalThis.fetch;
  const token = createSessionToken();
  const customerId = '123e4567-e89b-42d3-a456-426614174000';
  const orderId = 'kk_1766000000000_abcdef0123456789';
  const user = {
    id: customerId, email: 'customer@example.com', full_name: 'Test Customer', phone: '9876543210',
    company_name: null, role: 'customer', status: 'active', password_hash: 'not-used',
    created_at: new Date(), last_login_at: null,
  };
  const transaction: string[] = [];
  let released = false;
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      transaction.push(sql);
      if (sql === 'BEGIN' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('SELECT p.id,p.invoice_id,p.booking_id,p.amount,p.status,p.metadata,i.total,i.payment_status')) {
        assert.deepEqual(values, [orderId]);
        return { rows: [{
          id: 'payment-record-id', invoice_id: 'invoice-id', booking_id: null,
          amount: '125.50', status: 'Pending', metadata: { cashfreeOrderId: orderId },
          total: '200.00', payment_status: 'Partially Paid',
        }] };
      }
      if (sql.includes('SELECT COALESCE(SUM(amount),0) AS paid')) return { rows: [{ paid: '100.00' }] };
      if (sql.startsWith('UPDATE ') || sql.startsWith('INSERT INTO audit_log')) {
        throw new Error('An amount above the remaining balance must never mutate payment or invoice records.');
      }
      throw new Error(`Unexpected balance mismatch settlement query: ${sql}`);
    },
    release: () => { released = true; },
  };
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      if (sql.includes('FROM user_sessions s')) return { rows: [user], rowCount: 1 };
      if (sql.includes('INSERT INTO rate_limit_counters')) return { rows: [{ hit_count: 1 }], rowCount: 1 };
      if (sql.includes("p.metadata->>'cashfreeOrderId'")) {
        assert.deepEqual(values, [orderId, customerId]);
        return { rows: [{ id: 'payment-record-id' }], rowCount: 1 };
      }
      throw new Error(`Unexpected balance mismatch verification query: ${sql}`);
    },
    connect: async () => client,
  } as any;

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    if (String(input).startsWith('https://sandbox.cashfree.com/pg/orders/')) {
      assert.equal(init?.method, 'GET');
      return {
        ok: true,
        json: async () => ({
          order_id: orderId, order_status: 'PAID', order_currency: 'INR', order_amount: 125.50,
        }),
      } as Response;
    }
    return originalFetch(input, init);
  }) as typeof fetch;

  const app = express();
  app.use(express.json());
  app.use('/api/cashfree', createCashfreeRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start Cashfree balance test server');
  const origin = `http://127.0.0.1:${address.port}`;

  try {
    const response = await originalFetch(`${origin}/api/cashfree/verify/${orderId}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: origin,
        Cookie: `${SESSION_COOKIE_NAME}=${token}`,
      },
      body: '{}',
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      orderId, status: 'Unverified', verification: 'balance_mismatch',
    });
    assert.ok(transaction.includes('BEGIN'));
    assert.ok(transaction.includes('ROLLBACK'));
    assert.equal(transaction.some((sql) => sql === 'COMMIT'), false);
    assert.equal(transaction.some((sql) => sql.startsWith('UPDATE ')), false);
    assert.equal(transaction.some((sql) => sql.startsWith('INSERT INTO audit_log')), false);
    assert.equal(released, true);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    globalThis.fetch = originalFetch;
    for (const key of envKeys) {
      const value = previousEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('Cashfree webhook retries uncaptured or mismatched payment details without touching the database', async () => {
  const envKeys = ['CASHFREE_ENABLED', 'CASHFREE_APP_ID', 'CASHFREE_SECRET_KEY', 'CASHFREE_ENV', 'PUBLIC_APP_URL'] as const;
  const previousEnv = new Map(envKeys.map((key) => [key, process.env[key]]));
  const secret = 'sandbox-webhook-test-secret';
  process.env.CASHFREE_ENABLED = 'true';
  process.env.CASHFREE_APP_ID = 'sandbox-app-id';
  process.env.CASHFREE_SECRET_KEY = secret;
  process.env.CASHFREE_ENV = 'sandbox';
  process.env.PUBLIC_APP_URL = 'https://klickkar-security-staging.onrender.com';

  const originalFetch = globalThis.fetch;
  const orderId = 'kk_1766000000000_abcdef0123456789';
  const gatewayOrder = {
    order_id: orderId, order_status: 'PAID', order_currency: 'INR', order_amount: 125.5,
  };
  const invalidPayments: Record<string, Record<string, unknown> | 'gateway_error'> = {
    '444444444444': {
      cf_payment_id: '444444444444', order_id: orderId, payment_status: 'SUCCESS',
      is_captured: false, payment_currency: 'INR', order_currency: 'INR',
      order_amount: 125.5, payment_amount: 125.5,
    },
    '555555555555': {
      cf_payment_id: '555555555555', order_id: 'another-order', payment_status: 'SUCCESS',
      is_captured: true, payment_currency: 'INR', order_currency: 'INR',
      order_amount: 125.5, payment_amount: 125.5,
    },
    '666666666666': {
      cf_payment_id: '666666666666', order_id: orderId, payment_status: 'SUCCESS',
      is_captured: true, payment_currency: 'INR', order_currency: 'INR',
      order_amount: 125.51, payment_amount: 125.5,
    },
    '777777777777': 'gateway_error',
  };
  let paymentLookups = 0;
  let databaseTouches = 0;
  const pool = {
    connect: async () => { databaseTouches += 1; throw new Error('Invalid provider payment details must not open a settlement transaction.'); },
    query: async () => { databaseTouches += 1; throw new Error('Invalid provider payment details must not query the database.'); },
  } as any;

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    assert.equal(init?.method, 'GET');
    assert.equal(init?.redirect, 'error');
    if (url === 'https://sandbox.cashfree.com/pg/orders/' + orderId) {
      return { ok: true, json: async () => gatewayOrder } as Response;
    }
    const prefix = 'https://sandbox.cashfree.com/pg/orders/' + orderId + '/payments/';
    if (url.startsWith(prefix)) {
      paymentLookups += 1;
      const id = url.slice(prefix.length);
      const payload = invalidPayments[id];
      if (payload === 'gateway_error') {
        return { ok: false, json: async () => ({ message: 'sandbox unavailable' }) } as Response;
      }
      if (!payload) throw new Error('Unexpected payment ID lookup: ' + id);
      return { ok: true, json: async () => payload } as Response;
    }
    throw new Error('Unexpected Cashfree URL: ' + url);
  }) as typeof fetch;

  const app = express();
  app.use(express.json({
    verify: (req, _res, buffer) => { (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buffer); },
  }));
  app.use('/api/cashfree', createCashfreeRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start Cashfree payment verification rejection server');

  const sendWebhook = async (paymentId: string) => {
    const timestamp = String(Date.now());
    const webhookBody = Buffer.from(JSON.stringify({
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: {
        order: { order_id: orderId },
        payment: { payment_status: 'SUCCESS', cf_payment_id: paymentId },
      },
    }));
    const signature = createHmac('sha256', secret).update(timestamp).update(webhookBody).digest('base64');
    return originalFetch('http://127.0.0.1:' + address.port + '/api/cashfree/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': timestamp,
        'x-webhook-signature': signature,
      },
      body: webhookBody,
    });
  };

  try {
    for (const paymentId of ['444444444444', '555555555555', '666666666666']) {
      const response = await sendWebhook(paymentId);
      assert.equal(response.status, 409, 'uncaptured, wrong-order and wrong-order-amount responses remain retryable');
      assert.deepEqual(await response.json(), { received: false });
    }
    const unavailable = await sendWebhook('777777777777');
    assert.equal(unavailable.status, 500, 'Cashfree API errors must not be acknowledged as processed');
    assert.deepEqual(await unavailable.json(), { received: false });
    assert.equal(paymentLookups, 4);
    assert.equal(databaseTouches, 0, 'no provider detail mismatch or gateway API failure can reach settlement');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    globalThis.fetch = originalFetch;
    for (const key of envKeys) {
      const value = previousEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('Cashfree webhook verifies a signed success event and settles only after gateway order verification', async () => {
  const envKeys = ['CASHFREE_ENABLED', 'CASHFREE_APP_ID', 'CASHFREE_SECRET_KEY', 'CASHFREE_ENV', 'PUBLIC_APP_URL'] as const;
  const previousEnv = new Map(envKeys.map((key) => [key, process.env[key]]));
  const secret = 'sandbox-webhook-test-secret';
  process.env.CASHFREE_ENABLED = 'true';
  process.env.CASHFREE_APP_ID = 'sandbox-app-id';
  process.env.CASHFREE_SECRET_KEY = secret;
  process.env.CASHFREE_ENV = 'sandbox';
  process.env.PUBLIC_APP_URL = 'https://klickkar-security-staging.onrender.com';

  const originalFetch = globalThis.fetch;
  const orderId = 'kk_1766000000000_abcdef0123456789';
  const gatewayOrder = {
    order_id: orderId,
    order_status: 'PAID',
    order_currency: 'INR',
    order_amount: 125.5,
  };
  const timestamp = String(Date.now());
  const webhookBody = Buffer.from(JSON.stringify({
    type: 'PAYMENT_SUCCESS_WEBHOOK',
    data: {
      order: { order_id: orderId },
      payment: { payment_status: 'SUCCESS', cf_payment_id: '123456789012' },
    },
  }));
  const signature = createHmac('sha256', secret).update(timestamp).update(webhookBody).digest('base64');
  let gatewayVerified = false;
  let released = false;
  const transaction: string[] = [];
  const transactionValues: Array<unknown[] | undefined> = [];
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      transaction.push(sql);
      transactionValues.push(values);
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('SELECT p.id,p.invoice_id,p.booking_id,p.amount,p.status,p.metadata,i.total,i.payment_status')) {
        assert.deepEqual(values, [orderId]);
        return { rows: [{
          id: 'payment-record-id',
          invoice_id: 'invoice-id',
          booking_id: null,
          amount: '125.50',
          status: 'Pending',
          metadata: { cashfreeOrderId: orderId },
          total: '125.50',
          payment_status: 'Unpaid',
        }] };
      }
      if (sql.includes('SELECT COALESCE(SUM(amount),0) AS paid')) {
        return { rows: [{ paid: '0.00' }] };
      }
      if (sql.includes('UPDATE payment_records') || sql.includes('UPDATE invoices') || sql.includes('INSERT INTO audit_log')) {
        assert.equal(gatewayVerified, true, 'database settlement must follow gateway order verification');
        return { rows: [], rowCount: 1 };
      }
      throw new Error(`Unexpected webhook settlement query: ${sql}`);
    },
    release: () => { released = true; },
  };
  const pool = { connect: async () => client } as any;

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    assert.equal(init?.method, 'GET');
    assert.equal(init?.redirect, 'error');
    if (url === `https://sandbox.cashfree.com/pg/orders/${orderId}`) {
      return { ok: true, json: async () => gatewayOrder } as Response;
    }
    if (url === `https://sandbox.cashfree.com/pg/orders/${orderId}/payments/123456789012`) {
      gatewayVerified = true;
      return {
        ok: true,
        json: async () => ({
          cf_payment_id: '123456789012', order_id: orderId, payment_status: 'SUCCESS', is_captured: true,
          payment_currency: 'INR', order_currency: 'INR', order_amount: 125.5, payment_amount: 125.5,
        }),
      } as Response;
    }
    return originalFetch(input, init);
  }) as typeof fetch;

  const app = express();
  app.use(express.json({
    verify: (req, _res, buffer) => { (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buffer); },
  }));
  app.use('/api/cashfree', createCashfreeRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start valid Cashfree webhook test server');

  try {
    const response = await originalFetch(`http://127.0.0.1:${address.port}/api/cashfree/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': timestamp,
        'x-webhook-signature': signature,
      },
      body: webhookBody,
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { received: true });
    assert.equal(gatewayVerified, true, 'the webhook must fetch the canonical gateway order before settlement');
    assert.equal(released, true, 'the settlement database connection must be released');
    assert.ok(transaction.includes('BEGIN'));
    assert.ok(transaction.some((sql) => sql.includes("UPDATE payment_records SET status='Paid'")));
    assert.ok(transaction.some((sql) => sql.includes('UPDATE invoices SET payment_status=$2')));
    assert.ok(transaction.some((sql) => sql.includes('INSERT INTO audit_log')));
    assert.equal(transaction.at(-1), 'COMMIT');
    const paymentUpdateIndex = transaction.findIndex((sql) => sql.includes("UPDATE payment_records SET status='Paid'"));
    assert.equal(transactionValues[paymentUpdateIndex]?.[1], '123456789012');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    globalThis.fetch = originalFetch;
    for (const key of envKeys) {
      const value = previousEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});



test('Cashfree webhook records a distinct successful payment ID without settling the invoice twice', async () => {
  const envKeys = ['CASHFREE_ENABLED', 'CASHFREE_APP_ID', 'CASHFREE_SECRET_KEY', 'CASHFREE_ENV', 'PUBLIC_APP_URL'] as const;
  const previousEnv = new Map(envKeys.map((key) => [key, process.env[key]]));
  const secret = 'sandbox-webhook-test-secret';
  process.env.CASHFREE_ENABLED = 'true';
  process.env.CASHFREE_APP_ID = 'sandbox-app-id';
  process.env.CASHFREE_SECRET_KEY = secret;
  process.env.CASHFREE_ENV = 'sandbox';
  process.env.PUBLIC_APP_URL = 'https://klickkar-security-staging.onrender.com';

  const originalFetch = globalThis.fetch;
  const orderId = 'kk_1766000000000_abcdef0123456789';
  const gatewayOrder = {
    order_id: orderId,
    order_status: 'PAID',
    order_currency: 'INR',
    order_amount: 125.5,
  };
  const paymentMetadata: Record<string, unknown> = {
    cashfreeOrderId: orderId,
    cashfreePaymentId: '111111111111',
  };
  let duplicateAuditWrites = 0;
  let invoiceUpdates = 0;
  let primaryPaymentSettlements = 0;
  let released = false;
  let gatewayReads = 0;
  const transaction: string[] = [];

  const client = {
    query: async (sql: string, values?: unknown[]) => {
      transaction.push(sql);
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [], rowCount: 1 };
      if (sql.includes('SELECT p.id,p.invoice_id,p.booking_id,p.amount,p.status,p.metadata,i.total,i.payment_status')) {
        assert.deepEqual(values, [orderId]);
        return { rows: [{
          id: 'payment-record-id',
          invoice_id: 'invoice-id',
          booking_id: null,
          amount: '125.50',
          status: 'Paid',
          metadata: { ...paymentMetadata },
          total: '125.50',
          payment_status: 'Paid',
        }] };
      }
      if (sql.includes('UPDATE payment_records SET metadata=$2::jsonb')) {
        assert.equal(values?.[0], 'payment-record-id');
        Object.assign(paymentMetadata, JSON.parse(String(values?.[1])));
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('UPDATE payment_records SET transaction_reference=')) {
        primaryPaymentSettlements += 1;
        throw new Error('A second distinct payment ID must not overwrite the primary transaction reference.');
      }
      if (sql.includes("UPDATE payment_records SET status='Paid'")) {
        primaryPaymentSettlements += 1;
        throw new Error('A duplicate successful payment must not settle the same payment record again.');
      }
      if (sql.includes('UPDATE invoices SET payment_status=')) {
        invoiceUpdates += 1;
        throw new Error('A duplicate successful payment must not update invoice paid totals.');
      }
      if (sql.includes('INSERT INTO audit_log')) {
        assert.match(sql, /payment\.cashfree_duplicate_success_detected/);
        const auditMetadata = JSON.parse(String(values?.[1])) as Record<string, unknown>;
        assert.equal(auditMetadata.primaryCfPaymentId, '111111111111');
        assert.equal(auditMetadata.duplicateCfPaymentId, '222222222222');
        duplicateAuditWrites += 1;
        return { rows: [], rowCount: 1 };
      }
      throw new Error('Unexpected duplicate Cashfree settlement query: ' + sql);
    },
    release: () => { released = true; },
  };
  const pool = { connect: async () => client } as any;
  let paymentReads = 0;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    assert.equal(init?.method, 'GET');
    assert.equal(init?.redirect, 'error');
    if (url === 'https://sandbox.cashfree.com/pg/orders/' + orderId) {
      gatewayReads += 1;
      return { ok: true, json: async () => gatewayOrder } as Response;
    }
    if (url === 'https://sandbox.cashfree.com/pg/orders/' + orderId + '/payments/222222222222') {
      paymentReads += 1;
      return {
        ok: true,
        json: async () => ({
          cf_payment_id: '222222222222', order_id: orderId, payment_status: 'SUCCESS', is_captured: true,
          payment_currency: 'INR', order_currency: 'INR', order_amount: 125.5, payment_amount: 125.5,
        }),
      } as Response;
    }
    throw new Error('Unexpected Cashfree URL in terminal payment-state test: ' + url);
  }) as typeof fetch;

  const app = express();
  app.use(express.json({
    verify: (req, _res, buffer) => { (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buffer); },
  }));
  app.use('/api/cashfree', createCashfreeRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start duplicate Cashfree webhook test server');

  const sendWebhook = async () => {
    const timestamp = String(Date.now());
    const webhookBody = Buffer.from(JSON.stringify({
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: {
        order: { order_id: orderId },
        payment: { payment_status: 'SUCCESS', cf_payment_id: '222222222222' },
      },
    }));
    const signature = createHmac('sha256', secret).update(timestamp).update(webhookBody).digest('base64');
    return originalFetch('http://127.0.0.1:' + address.port + '/api/cashfree/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': timestamp,
        'x-webhook-signature': signature,
      },
      body: webhookBody,
    });
  };

  try {
    const first = await sendWebhook();
    assert.equal(first.status, 200);
    assert.deepEqual(await first.json(), { received: true, duplicatePaymentDetected: true });

    const repeated = await sendWebhook();
    assert.equal(repeated.status, 200);
    assert.deepEqual(await repeated.json(), { received: true, duplicatePaymentDetected: true });

    assert.equal(gatewayReads, 2, 'each signed event is checked against the canonical Cashfree order');
    assert.equal(paymentReads, 2, 'each payment ID is independently fetched and verified');
    assert.equal(duplicateAuditWrites, 1, 'the same secondary payment ID is audited only once');
    assert.deepEqual(paymentMetadata.cashfreeDuplicatePaymentIds, ['222222222222']);
    assert.equal(paymentMetadata.cashfreePaymentId, '111111111111',
      'the original successful payment ID remains the primary transaction reference');
    assert.equal(invoiceUpdates, 0, 'the invoice is not settled a second time');
    assert.equal(primaryPaymentSettlements, 0, 'the primary payment reference is not overwritten');
    assert.equal(released, true);
    assert.equal(transaction.filter(sql => sql === 'COMMIT').length, 2);
    assert.equal(transaction.some(sql => sql.includes('SELECT COALESCE(SUM(amount),0) AS paid')), false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    globalThis.fetch = originalFetch;
    for (const key of envKeys) {
      const value = previousEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});



test('Cashfree webhook does not overwrite a failed payment record when the order reports PAID', async () => {
  const envKeys = ['CASHFREE_ENABLED', 'CASHFREE_APP_ID', 'CASHFREE_SECRET_KEY', 'CASHFREE_ENV', 'PUBLIC_APP_URL'] as const;
  const previousEnv = new Map(envKeys.map((key) => [key, process.env[key]]));
  const secret = 'sandbox-webhook-test-secret';
  process.env.CASHFREE_ENABLED = 'true';
  process.env.CASHFREE_APP_ID = 'sandbox-app-id';
  process.env.CASHFREE_SECRET_KEY = secret;
  process.env.CASHFREE_ENV = 'sandbox';
  process.env.PUBLIC_APP_URL = 'https://klickkar-security-staging.onrender.com';

  const originalFetch = globalThis.fetch;
  const orderId = 'kk_1766000000000_abcdef0123456789';
  const gatewayOrder = {
    order_id: orderId,
    order_status: 'PAID',
    order_currency: 'INR',
    order_amount: 125.5,
  };
  const queries: string[] = [];
  let released = false;
  let gatewayReads = 0;
  let paymentReads = 0;
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      queries.push(sql);
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [], rowCount: 1 };
      if (sql.includes('SELECT p.id,p.invoice_id,p.booking_id,p.amount,p.status,p.metadata,i.total,i.payment_status')) {
        assert.deepEqual(values, [orderId]);
        return { rows: [{
          id: 'payment-record-id',
          invoice_id: 'invoice-id',
          booking_id: null,
          amount: '125.50',
          status: 'Failed',
          metadata: { cashfreeOrderId: orderId },
          total: '125.50',
          payment_status: 'Unpaid',
        }] };
      }
      throw new Error('Unexpected SQL for a terminal Cashfree payment state: ' + sql);
    },
    release: () => { released = true; },
  };
  const pool = { connect: async () => client } as any;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    assert.equal(init?.method, 'GET');
    assert.equal(init?.redirect, 'error');
    if (url === 'https://sandbox.cashfree.com/pg/orders/' + orderId) {
      gatewayReads += 1;
      return { ok: true, json: async () => gatewayOrder } as Response;
    }
    if (url === 'https://sandbox.cashfree.com/pg/orders/' + orderId + '/payments/333333333333') {
      paymentReads += 1;
      return {
        ok: true,
        json: async () => ({
          cf_payment_id: '333333333333', order_id: orderId, payment_status: 'SUCCESS', is_captured: true,
          payment_currency: 'INR', order_currency: 'INR', order_amount: 125.5, payment_amount: 125.5,
        }),
      } as Response;
    }
    throw new Error('Unexpected Cashfree URL in terminal payment-state test: ' + url);
  }) as typeof fetch;

  const app = express();
  app.use(express.json({
    verify: (req, _res, buffer) => { (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buffer); },
  }));
  app.use('/api/cashfree', createCashfreeRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start Cashfree payment-state regression server');

  try {
    const timestamp = String(Date.now());
    const webhookBody = Buffer.from(JSON.stringify({
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: {
        order: { order_id: orderId },
        payment: { payment_status: 'SUCCESS', cf_payment_id: '333333333333' },
      },
    }));
    const signature = createHmac('sha256', secret).update(timestamp).update(webhookBody).digest('base64');
    const response = await originalFetch('http://127.0.0.1:' + address.port + '/api/cashfree/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': timestamp,
        'x-webhook-signature': signature,
      },
      body: webhookBody,
    });

    assert.equal(response.status, 409, 'the conflicting success remains retryable for reconciliation');
    assert.deepEqual(await response.json(), { received: false });
    assert.equal(gatewayReads, 1);
    assert.equal(paymentReads, 1);
    assert.equal(queries.filter((sql) => sql === 'ROLLBACK').length, 1);
    assert.equal(queries.some((sql) => sql === 'COMMIT'), false);
    assert.equal(queries.some((sql) => sql.startsWith('UPDATE ') || sql.startsWith('INSERT ')), false,
      'a non-Pending payment row must not be changed by webhook settlement');
    assert.equal(queries.some((sql) => sql.includes('SELECT COALESCE(SUM(amount),0) AS paid')), false,
      'invoice paid totals must not be recalculated for a conflicting payment state');
    assert.equal(released, true);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    globalThis.fetch = originalFetch;
    for (const key of envKeys) {
      const value = previousEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('Cashfree checkout happy path creates only a pending INR record and releases its invoice lock', async () => {
  const envKeys = ['CASHFREE_ENABLED', 'CASHFREE_APP_ID', 'CASHFREE_SECRET_KEY', 'CASHFREE_ENV', 'PUBLIC_APP_URL'] as const;
  const previousEnv = new Map(envKeys.map((key) => [key, process.env[key]]));
  process.env.CASHFREE_ENABLED = 'true';
  process.env.CASHFREE_APP_ID = 'sandbox-app-id';
  process.env.CASHFREE_SECRET_KEY = 'sandbox-test-secret';
  process.env.CASHFREE_ENV = 'sandbox';
  process.env.PUBLIC_APP_URL = 'https://klickkar-security-staging.onrender.com';

  const originalFetch = globalThis.fetch;
  const token = createSessionToken();
  const customerId = '123e4567-e89b-42d3-a456-426614174000';
  const invoiceId = '123e4567-e89b-42d3-a456-426614174001';
  const bookingId = '123e4567-e89b-42d3-a456-426614174002';
  const user = {
    id: customerId,
    email: 'customer@example.com',
    full_name: 'Test Customer',
    phone: '9876543210',
    company_name: null,
    role: 'customer',
    status: 'active',
    created_at: new Date(),
    last_login_at: null,
  };
  const transaction: string[] = [];
  let insertedValues: unknown[] | undefined;
  let released = false;
  let gatewayRequest: { url: string; init?: RequestInit; payload?: Record<string, any> } | undefined;

  const client = {
    query: async (sql: string, values?: unknown[]) => {
      transaction.push(sql);
      if (sql.includes('pg_try_advisory_lock')) {
        assert.deepEqual(values, ['klickkar:cashfree-checkout:' + invoiceId]);
        return { rows: [{ locked: true }], rowCount: 1 };
      }
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [], rowCount: 1 };
      if (sql.includes('SELECT i.id,i.invoice_number,i.booking_id,i.total,i.customer_user_id')) {
        assert.deepEqual(values, [invoiceId, customerId]);
        return { rows: [{
          id: invoiceId,
          invoice_number: 'KK-INV-STAGING-001',
          booking_id: bookingId,
          total: '100.00',
          customer_user_id: customerId,
          status: 'Issued',
          payment_status: 'Partially Paid',
          customer_phone: '+91 98765 43210',
        }], rowCount: 1 };
      }
      if (sql.includes('SELECT id,amount,idempotency_key,metadata FROM payment_records')) return { rows: [], rowCount: 0 };
      if (sql.includes('SELECT COALESCE(SUM(amount),0) AS paid')) {
        assert.deepEqual(values, [invoiceId]);
        return { rows: [{ paid: '25.25' }], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO payment_records')) {
        insertedValues = values;
        assert.match(sql, /'INR','Cashfree','Pending'/);
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('UPDATE payment_records') && sql.includes("metadata->>'cashfreeOrderId'")) {
        assert.equal(values?.[0], insertedValues?.[0]);
        const patch = JSON.parse(String(values?.[1])) as Record<string, unknown>;
        assert.equal(patch.cashfreePaymentSessionId, 'sandbox-session-placeholder');
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('pg_advisory_unlock')) {
        assert.deepEqual(values, ['klickkar:cashfree-checkout:' + invoiceId]);
        return { rows: [{ pg_advisory_unlock: true }], rowCount: 1 };
      }
      throw new Error('Unexpected database query in Cashfree checkout happy-path test: ' + sql);
    },
    release: () => { released = true; },
  };

  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      if (sql.includes('FROM user_sessions s')) {
        assert.equal(values?.[0], hashSessionToken(token));
        return { rows: [user], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO rate_limit_counters')) return { rows: [{ hit_count: 1 }], rowCount: 1 };
      throw new Error('Unexpected pool query in Cashfree checkout happy-path test: ' + sql);
    },
    connect: async () => client,
  } as any;

  const gatewayOrder = { order_id: 'gateway-order-placeholder', payment_session_id: 'sandbox-session-placeholder' };
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    assert.equal(url, 'https://sandbox.cashfree.com/pg/orders');
    assert.equal(init?.method, 'POST');
    assert.equal(init?.redirect, 'error');
    const headers = new Headers(init?.headers);
    assert.match(headers.get('x-idempotency-key') || '', /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    assert.ok(transaction.includes('COMMIT'), 'the Pending order must commit before the Cashfree request');
    gatewayRequest = {
      url,
      init,
      payload: JSON.parse(String(init?.body || '{}')) as Record<string, any>,
    };
    return {
      ok: true,
      json: async () => ({
        ...gatewayOrder,
        order_id: gatewayRequest?.payload?.order_id,
      }),
    } as Response;
  }) as typeof fetch;

  const app = express();
  app.use(express.json());
  app.use('/api/cashfree', createCashfreeRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start Cashfree checkout happy-path test server');
  const origin = 'http://127.0.0.1:' + address.port;

  try {
    const response = await originalFetch(origin + '/api/cashfree/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: origin,
        Cookie: SESSION_COOKIE_NAME + '=' + token,
      },
      body: JSON.stringify({ invoiceId }),
    });
    assert.equal(response.status, 201);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const body = await response.json() as Record<string, unknown>;

    assert.equal(body.orderId, gatewayRequest?.payload?.order_id);
    assert.equal(body.paymentSessionId, 'sandbox-session-placeholder');
    assert.equal(body.environment, 'sandbox');
    assert.equal(Object.hasOwn(body, 'appId'), false);
    assert.equal(Object.hasOwn(body, 'secretKey'), false);

    assert.equal(gatewayRequest?.payload?.order_amount, 74.75,
      'gateway order amount must equal the outstanding invoice balance in INR');
    assert.equal(gatewayRequest?.payload?.order_currency, 'INR');
    assert.equal(gatewayRequest?.payload?.customer_details?.customer_phone, '9876543210');
    assert.equal(
      gatewayRequest?.payload?.order_meta?.return_url,
      'https://klickkar-security-staging.onrender.com/?cashfree_order_id={order_id}',
    );
    assert.equal(
      gatewayRequest?.payload?.order_meta?.notify_url,
      'https://klickkar-security-staging.onrender.com/api/cashfree/webhook',
    );

    assert.ok(insertedValues, 'a pending payment record must be created for the gateway order');
    assert.equal(insertedValues?.[2], bookingId);
    assert.equal(insertedValues?.[3], invoiceId);
    assert.equal(insertedValues?.[4], customerId);
    assert.equal(insertedValues?.[5], 74.75);
    const idempotencyKey = String(insertedValues?.[6] || '');
    assert.match(idempotencyKey, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    assert.equal(new Headers(gatewayRequest?.init?.headers).get('x-idempotency-key'), idempotencyKey);
    const metadata = JSON.parse(String(insertedValues?.[7])) as Record<string, any>;
    assert.equal(metadata.cashfreeOrderId, body.orderId);
    assert.equal(metadata.gateway, 'Cashfree');
    assert.equal(metadata.cashfreeCreateOrderPayload?.order_id, body.orderId);
    assert.equal(metadata.cashfreeCreateOrderPayload?.order_amount, 74.75);
    assert.equal(metadata.cashfreeCreateOrderPayload?.customer_details?.customer_phone, '9876543210');
    assert.equal(Object.hasOwn(metadata.cashfreeCreateOrderPayload?.customer_details || {}, 'customer_email'), false);
    assert.equal(Object.hasOwn(metadata, 'cashfreePaymentSessionId'), false,
      'the payment session is stored only after Cashfree responds');

    assert.ok(transaction.includes('BEGIN'));
    assert.ok(transaction.filter((sql) => sql === 'COMMIT').length >= 2,
      'the pending order and later session update use separate commits');
    assert.equal(transaction.some((sql) => sql.includes("UPDATE payment_records SET status='Paid'")), false,
      'checkout creation must never mark a payment as successful');
    assert.ok(transaction.some((sql) => sql.includes('pg_try_advisory_lock')));
    assert.ok(transaction.some((sql) => sql.includes('pg_advisory_unlock')));
    assert.equal(released, true, 'the dedicated invoice-lock session must always be released');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    globalThis.fetch = originalFetch;
    for (const key of envKeys) {
      const value = previousEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});


test('Cashfree checkout reuses a matching active pending order without creating a duplicate payment', async () => {
  const envKeys = ['CASHFREE_ENABLED', 'CASHFREE_APP_ID', 'CASHFREE_SECRET_KEY', 'CASHFREE_ENV', 'PUBLIC_APP_URL'] as const;
  const previousEnv = new Map(envKeys.map((key) => [key, process.env[key]]));
  process.env.CASHFREE_ENABLED = 'true';
  process.env.CASHFREE_APP_ID = 'sandbox-app-id';
  process.env.CASHFREE_SECRET_KEY = 'sandbox-test-secret';
  process.env.CASHFREE_ENV = 'sandbox';
  process.env.PUBLIC_APP_URL = 'https://klickkar-security-staging.onrender.com';

  const originalFetch = globalThis.fetch;
  const token = createSessionToken();
  const customerId = '123e4567-e89b-42d3-a456-426614174000';
  const invoiceId = '123e4567-e89b-42d3-a456-426614174001';
  const pendingOrderId = 'kk_1766000000000_abcdef0123456789';
  const pendingSessionId = 'existing-sandbox-session';
  const user = {
    id: customerId,
    email: 'customer@example.com',
    full_name: 'Test Customer',
    phone: '9876543210',
    company_name: null,
    role: 'customer',
    status: 'active',
    created_at: new Date(),
    last_login_at: null,
  };
  const transaction: string[] = [];
  let gatewayFetches = 0;
  let released = false;

  const client = {
    query: async (sql: string, values?: unknown[]) => {
      transaction.push(sql);
      if (sql.includes('pg_try_advisory_lock')) {
        assert.deepEqual(values, ['klickkar:cashfree-checkout:' + invoiceId]);
        return { rows: [{ locked: true }], rowCount: 1 };
      }
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [], rowCount: 1 };
      if (sql.includes('SELECT i.id,i.invoice_number,i.booking_id,i.total,i.customer_user_id')) {
        assert.deepEqual(values, [invoiceId, customerId]);
        return { rows: [{
          id: invoiceId,
          invoice_number: 'KK-INV-STAGING-002',
          booking_id: null,
          total: '100.00',
          customer_user_id: customerId,
          status: 'Issued',
          payment_status: 'Unpaid',
          customer_phone: '9876543210',
        }], rowCount: 1 };
      }
      if (sql.includes('SELECT id,amount,idempotency_key,metadata FROM payment_records')) {
        assert.deepEqual(values, [invoiceId]);
        return { rows: [{
          id: 'existing-pending-payment',
          amount: '100.00',
          metadata: {
            cashfreeOrderId: pendingOrderId,
            cashfreePaymentSessionId: pendingSessionId,
          },
        }], rowCount: 1 };
      }
      if (sql.includes('pg_advisory_unlock')) {
        assert.deepEqual(values, ['klickkar:cashfree-checkout:' + invoiceId]);
        return { rows: [{ pg_advisory_unlock: true }], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO payment_records') || sql.startsWith('UPDATE payment_records')
        || sql.startsWith('UPDATE invoices')) {
        throw new Error('An active matching checkout must be reused without inserting or mutating payment records.');
      }
      throw new Error('Unexpected database query in Cashfree pending-order reuse test: ' + sql);
    },
    release: () => { released = true; },
  };

  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      if (sql.includes('FROM user_sessions s')) {
        assert.equal(values?.[0], hashSessionToken(token));
        return { rows: [user], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO rate_limit_counters')) return { rows: [{ hit_count: 1 }], rowCount: 1 };
      throw new Error('Unexpected pool query in Cashfree pending-order reuse test: ' + sql);
    },
    connect: async () => client,
  } as any;

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    gatewayFetches += 1;
    assert.equal(String(input), 'https://sandbox.cashfree.com/pg/orders/' + pendingOrderId);
    assert.equal(init?.method, 'GET', 'an existing pending order must be verified with a read-only gateway lookup');
    assert.equal(init?.redirect, 'error');
    return {
      ok: true,
      json: async () => ({
        order_id: pendingOrderId,
        order_status: 'ACTIVE',
        order_currency: 'INR',
        order_amount: 100,
      }),
    } as Response;
  }) as typeof fetch;

  const app = express();
  app.use(express.json());
  app.use('/api/cashfree', createCashfreeRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start Cashfree pending-order reuse test server');
  const origin = 'http://127.0.0.1:' + address.port;

  try {
    const response = await originalFetch(origin + '/api/cashfree/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: origin,
        Cookie: SESSION_COOKIE_NAME + '=' + token,
      },
      body: JSON.stringify({ invoiceId }),
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), {
      orderId: pendingOrderId,
      paymentSessionId: pendingSessionId,
      environment: 'sandbox',
      reused: true,
    });
    assert.equal(gatewayFetches, 1, 'the existing order must be checked at Cashfree before reuse');
    assert.equal(transaction.some((sql) => sql.includes('INSERT INTO payment_records')), false);
    assert.equal(transaction.some((sql) => sql.startsWith('UPDATE payment_records')), false);
    assert.ok(transaction.includes('COMMIT'));
    assert.ok(transaction.some((sql) => sql.includes('pg_advisory_unlock')));
    assert.equal(released, true, 'the dedicated invoice-lock session must always be released');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    globalThis.fetch = originalFetch;
    for (const key of envKeys) {
      const value = previousEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});


test('Cashfree checkout recovers a gateway timeout with the same persisted order ID, payload and UUID', async () => {
  const envKeys = ['CASHFREE_ENABLED', 'CASHFREE_APP_ID', 'CASHFREE_SECRET_KEY', 'CASHFREE_ENV', 'PUBLIC_APP_URL'] as const;
  const previousEnv = new Map(envKeys.map((key) => [key, process.env[key]]));
  process.env.CASHFREE_ENABLED = 'true';
  process.env.CASHFREE_APP_ID = 'sandbox-app-id';
  process.env.CASHFREE_SECRET_KEY = 'sandbox-test-secret';
  process.env.CASHFREE_ENV = 'sandbox';
  process.env.PUBLIC_APP_URL = 'https://klickkar-security-staging.onrender.com';

  const originalFetch = globalThis.fetch;
  const token = createSessionToken();
  const customerId = '123e4567-e89b-42d3-a456-426614174000';
  const invoiceId = '123e4567-e89b-42d3-a456-426614174001';
  const bookingId = '123e4567-e89b-42d3-a456-426614174002';
  const user = {
    id: customerId, email: 'customer@example.com', full_name: 'Test Customer',
    phone: '9876543210', company_name: null, role: 'customer', status: 'active',
    created_at: new Date(), last_login_at: null,
  };
  const transaction: string[] = [];
  const pendingPayments: Array<Record<string, any>> = [];
  let insertCount = 0;
  let simulatedRemoteOrderCreated = false;
  const gatewayAttempts: Array<{ body: string; key: string }> = [];
  let released = false;

  const client = {
    query: async (sql: string, values?: unknown[]) => {
      transaction.push(sql);
      if (sql.includes('pg_try_advisory_lock')) {
        assert.deepEqual(values, ['klickkar:cashfree-checkout:' + invoiceId]);
        return { rows: [{ locked: true }], rowCount: 1 };
      }
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [], rowCount: 1 };
      if (sql.includes('SELECT i.id,i.invoice_number,i.booking_id,i.total,i.customer_user_id')) {
        return { rows: [{
          id: invoiceId, invoice_number: 'KK-INV-STAGING-RETRY', booking_id: bookingId,
          total: '100.00', customer_user_id: customerId, status: 'Issued',
          payment_status: 'Unpaid', customer_phone: '9876543210',
        }], rowCount: 1 };
      }
      if (sql.includes('SELECT id,amount,idempotency_key,metadata FROM payment_records')) {
        return { rows: pendingPayments.length ? [pendingPayments[0]] : [], rowCount: pendingPayments.length ? 1 : 0 };
      }
      if (sql.includes('SELECT COALESCE(SUM(amount),0) AS paid')) {
        return { rows: [{ paid: '0.00' }], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO payment_records')) {
        insertCount += 1;
        pendingPayments.push({
          id: values?.[0], amount: values?.[5], idempotency_key: values?.[6],
          metadata: JSON.parse(String(values?.[7])),
        });
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('UPDATE payment_records') && sql.includes("metadata->>'cashfreeOrderId'")) {
        const storedPayment = pendingPayments[0];
        assert.ok(storedPayment);
        const patch = JSON.parse(String(values?.[1])) as Record<string, unknown>;
        storedPayment.metadata = { ...storedPayment.metadata, ...patch };
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('pg_advisory_unlock')) {
        assert.deepEqual(values, ['klickkar:cashfree-checkout:' + invoiceId]);
        return { rows: [{ pg_advisory_unlock: true }], rowCount: 1 };
      }
      throw new Error('Unexpected database query in Cashfree timeout-retry test: ' + sql);
    },
    release: () => { released = true; },
  };
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      if (sql.includes('FROM user_sessions s')) {
        assert.equal(values?.[0], hashSessionToken(token));
        return { rows: [user], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO rate_limit_counters')) return { rows: [{ hit_count: 1 }], rowCount: 1 };
      throw new Error('Unexpected pool query in Cashfree timeout-retry test: ' + sql);
    },
    connect: async () => client,
  } as any;

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    assert.equal(String(input), 'https://sandbox.cashfree.com/pg/orders');
    assert.equal(init?.method, 'POST');
    assert.equal(init?.redirect, 'error');
    assert.ok(transaction.includes('COMMIT'), 'the local Pending payment must commit before contacting Cashfree');
    const body = String(init?.body || '');
    const key = new Headers(init?.headers).get('x-idempotency-key') || '';
    assert.match(key, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    gatewayAttempts.push({ body, key });
    if (gatewayAttempts.length === 1) {
      simulatedRemoteOrderCreated = true;
      throw new Error('simulated socket timeout after Cashfree accepted the order');
    }
    assert.equal(simulatedRemoteOrderCreated, true);
    return {
      ok: true,
      json: async () => ({
        order_id: JSON.parse(body).order_id,
        payment_session_id: 'sandbox-recovered-session',
      }),
    } as Response;
  }) as typeof fetch;

  const app = express();
  app.use(express.json());
  app.use('/api/cashfree', createCashfreeRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start Cashfree timeout-retry test server');
  const origin = 'http://127.0.0.1:' + address.port;

  try {
    const request = () => originalFetch(origin + '/api/cashfree/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: origin,
        Cookie: SESSION_COOKIE_NAME + '=' + token,
      },
      body: JSON.stringify({ invoiceId }),
    });
    const firstResponse = await request();
    assert.equal(firstResponse.status, 502);
    assert.ok(simulatedRemoteOrderCreated);
    const storedPayment = pendingPayments[0];
    assert.ok(storedPayment, 'the precommitted Pending payment must survive the gateway timeout');
    assert.equal(insertCount, 1);
    assert.equal(Object.hasOwn(storedPayment.metadata, 'cashfreePaymentSessionId'), false);

    const secondResponse = await request();
    assert.equal(secondResponse.status, 200);
    assert.deepEqual(await secondResponse.json(), {
      orderId: storedPayment.metadata.cashfreeOrderId,
      paymentSessionId: 'sandbox-recovered-session',
      environment: 'sandbox',
      reused: true,
    });
    assert.equal(gatewayAttempts.length, 2);
    assert.equal(gatewayAttempts[1].body, gatewayAttempts[0].body,
      'retry must replay the exact request body persisted before the first gateway call');
    assert.equal(gatewayAttempts[1].key, gatewayAttempts[0].key,
      'retry must reuse the original persisted idempotency UUID');
    assert.equal(insertCount, 1, 'retry must not create another payment row');
    assert.equal(storedPayment.metadata.cashfreePaymentSessionId, 'sandbox-recovered-session');
    assert.equal(transaction.filter((sql) => sql.includes('INSERT INTO payment_records')).length, 1);
    assert.equal(released, true, 'invoice advisory lock connections are released');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    globalThis.fetch = originalFetch;
    for (const key of envKeys) {
      const value = previousEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
test('Cashfree webhook ignores signed non-success event types before gateway or database access', async () => {
  const envKeys = ['CASHFREE_ENABLED', 'CASHFREE_APP_ID', 'CASHFREE_SECRET_KEY', 'CASHFREE_ENV', 'PUBLIC_APP_URL'] as const;
  const previous = new Map(envKeys.map((key) => [key, process.env[key]]));
  const secret = 'sandbox-webhook-test-secret';
  process.env.CASHFREE_ENABLED = 'true';
  process.env.CASHFREE_APP_ID = 'sandbox-app-id';
  process.env.CASHFREE_SECRET_KEY = secret;
  process.env.CASHFREE_ENV = 'sandbox';
  process.env.PUBLIC_APP_URL = 'https://klickkar-security-staging.onrender.com';

  const originalFetch = globalThis.fetch;
  let gatewayRequests = 0;
  let databaseCalls = 0;
  const pool = {
    query: async () => { databaseCalls += 1; return { rows: [] }; },
    connect: async () => { databaseCalls += 1; throw new Error('Non-success event must not open settlement transaction.'); },
  } as any;
  globalThis.fetch = (async () => {
    gatewayRequests += 1;
    throw new Error('Non-success event must not contact Cashfree APIs.');
  }) as typeof fetch;

  const app = express();
  app.use(express.json({
    verify: (req, _res, buffer) => { (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buffer); },
  }));
  app.use('/api/cashfree', createCashfreeRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start Cashfree webhook event-type test server');

  try {
    const timestamp = String(Date.now());
    const webhookBody = Buffer.from(JSON.stringify({
      type: 'PAYMENT_FAILED_WEBHOOK',
      data: {
        order: { order_id: 'kk_1766000000000_abcdef0123456789' },
        payment: { payment_status: 'SUCCESS', cf_payment_id: '123456789012' },
      },
    }));
    const signature = createHmac('sha256', secret).update(timestamp).update(webhookBody).digest('base64');
    const response = await originalFetch(`http://127.0.0.1:${address.port}/api/cashfree/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-timestamp': timestamp,
        'x-webhook-signature': signature,
      },
      body: webhookBody,
    });

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { received: true });
    assert.equal(gatewayRequests, 0, 'a non-success event type must not reach gateway verification');
    assert.equal(databaseCalls, 0, 'a non-success event type must not reach payment settlement');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    globalThis.fetch = originalFetch;
    for (const key of envKeys) {
      const value = previous.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
