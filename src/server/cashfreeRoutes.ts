import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Router, Request, Response } from 'express';
import type { Pool, PoolClient } from 'pg';
import { requireAuthenticated } from './authRoutes.ts';
import { isSharedRateLimited } from './sharedRateLimit.ts';
import { exceedsOutstandingBalance, isFullyPaid } from '../utils/money.ts';

const API_VERSION = '2025-01-01';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type AuthRequest = Request & { rawBody?: Buffer };

function sameOrigin(req: Request): boolean {
  const origin = req.get('origin');
  const host = req.get('host');
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    const expected = new URL(`${req.protocol}://${host}`);
    return parsed.origin === expected.origin && !parsed.username && !parsed.password
      && parsed.pathname === '/' && !parsed.search && !parsed.hash;
  } catch { return false; }
}

export function validateCashfreePublicUrl(value: string, environment: string): string | null {
  if (environment !== 'sandbox' && environment !== 'production') return null;
  try {
    if (value.trim() !== value) return null;
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password
      || parsed.pathname !== '/' || parsed.search || parsed.hash) return null;
    const origin = parsed.origin;
    const allowedOrigin = environment === 'production'
      ? 'https://www.klickkar.com'
      : 'https://klickkar-security-staging.onrender.com';
    if (origin !== allowedOrigin) return null;
    return origin;
  } catch { return null; }
}

function cashfreeConfig() {
  const appId = process.env.CASHFREE_APP_ID?.trim();
  const secretKey = process.env.CASHFREE_SECRET_KEY;
  const environment = process.env.CASHFREE_ENV;
  if (process.env.CASHFREE_ENABLED !== 'true' || !appId || !secretKey
    || (environment !== 'sandbox' && environment !== 'production')) return null;
  const publicUrl = validateCashfreePublicUrl(process.env.PUBLIC_APP_URL || '', environment);
  if (!publicUrl) return null;
  return {
    appId, secretKey, environment, publicUrl,
    baseUrl: environment === 'production' ? 'https://api.cashfree.com/pg' : 'https://sandbox.cashfree.com/pg',
  };
}

/** Serialize booking-level paid/billed totals across payments on different invoices. */
export async function lockBookingForCashfreeReconciliation(client: PoolClient, bookingId: string): Promise<void> {
  await client.query('SELECT id FROM bookings WHERE id=$1 FOR UPDATE', [bookingId]);
}

export function isCashfreeINROrderAmountSupported(amount: unknown): boolean {
  const value = Number(amount);
  return Number.isFinite(value) && value >= 1;
}

export function cashfreeWebhookShouldRetrySettlement(kind: string): boolean {
  return kind !== 'paid' && kind !== 'already_paid' && kind !== 'duplicate_payment';
}

export function isCashfreeSettlementConfirmed(kind: string): boolean {
  return kind === 'paid' || kind === 'already_paid';
}

export function cashfreeVerificationStatus(settlementKind: string, orderStatus: unknown): 'Paid' | 'Pending' | 'Unverified' {
  if (isCashfreeSettlementConfirmed(settlementKind)) return 'Paid';
  if (settlementKind === 'not_paid' && orderStatus === 'ACTIVE') return 'Pending';
  return 'Unverified';
}

export function resolvePendingCashfreeOrderAction(
  orderId: unknown,
  paymentSessionId: unknown,
  orderStatus: unknown,
  gatewayOrderId?: unknown,
  gatewayCurrency?: unknown,
  gatewayAmount?: unknown,
  expectedAmount?: unknown,
): 'missing_order' | 'settle' | 'reuse' | 'reconcile' | 'expired' {
  if (typeof orderId !== 'string' || !orderId.trim()) return 'missing_order';
  const expected = Number(expectedAmount);
  const actual = Number(gatewayAmount);
  const gatewayMatches = gatewayOrderId === orderId && gatewayCurrency === 'INR'
    && Number.isFinite(expected) && expected > 0
    && Number.isFinite(actual) && Math.round(actual * 100) === Math.round(expected * 100);
  if (orderStatus === 'PAID') return gatewayMatches ? 'settle' : 'reconcile';
  if (orderStatus === 'ACTIVE') {
    if (typeof paymentSessionId !== 'string' || !paymentSessionId.trim() || !gatewayMatches) return 'reconcile';
    return 'reuse';
  }
  // Cashfree can move an EXPIRED order to PAID during an in-flight payment TTL.
  // TERMINATION_REQUESTED is also transitional; only confirmed TERMINATED unlocks a new order.
  if (orderStatus === 'TERMINATED') return gatewayMatches ? 'expired' : 'reconcile';
  return 'reconcile';
}

export function isCashfreeWebhookTimestampFresh(timestamp: string, nowMs = Date.now(), toleranceMs = 5 * 60 * 1000): boolean {
  if (!/^\d{10,16}$/.test(timestamp) || !Number.isFinite(nowMs) || !Number.isFinite(toleranceMs) || toleranceMs < 0) return false;
  const numericTimestamp = Number(timestamp);
  const timestampMs = timestamp.length === 10 ? numericTimestamp * 1000 : numericTimestamp;
  if (!Number.isFinite(timestampMs)) return false;
  const ageMs = nowMs - timestampMs;
  return ageMs >= -60 * 1000 && ageMs <= toleranceMs;
}

export function verifyCashfreeWebhookSignature(signature: string, timestamp: string, rawBody: Buffer, secret: string): boolean {
  if (!signature || !timestamp || !rawBody.length || !secret || !/^\d{10,16}$/.test(timestamp)) return false;
  try {
    const expected = createHmac('sha256', secret).update(timestamp).update(rawBody).digest();
    const received = Buffer.from(signature, 'base64');
    // Node's base64 decoder ignores some malformed characters; require canonical encoding.
    if (received.length !== expected.length || received.toString('base64') !== signature) return false;
    return timingSafeEqual(received, expected);
  } catch { return false; }
}

function readPersistedCashfreeOrderRequest(
  metadata: unknown,
  orderId: string,
  expectedAmount: unknown,
): Record<string, unknown> | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const payload = (metadata as Record<string, unknown>).cashfreeCreateOrderPayload;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const request = payload as Record<string, unknown>;
  const amount = Number(request.order_amount);
  const expected = Number(expectedAmount);
  if (request.order_id !== orderId || request.order_currency !== 'INR'
    || !Number.isFinite(amount) || !Number.isFinite(expected)
    || Math.round(amount * 100) !== Math.round(expected * 100)) return null;
  const customer = request.customer_details;
  const orderMeta = request.order_meta;
  if (!customer || typeof customer !== 'object' || Array.isArray(customer)
    || !orderMeta || typeof orderMeta !== 'object' || Array.isArray(orderMeta)) return null;
  return request;
}

export async function cashfreeFetch(config: { appId: string; secretKey: string; environment: string; publicUrl: string; baseUrl: string }, path: string, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  // Caller-supplied headers may add metadata, but cannot replace gateway credentials or API defaults.
  headers.set('x-client-id', config.appId);
  headers.set('x-client-secret', config.secretKey);
  headers.set('x-api-version', API_VERSION);
  headers.set('Accept', 'application/json');
  headers.set('Content-Type', 'application/json');

  const response = await fetch(`${config.baseUrl}${path}`, {
    ...init,
    headers,
    // Never forward gateway credentials through an HTTP redirect to another origin.
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  const payload = await response.json().catch(() => null) as Record<string, unknown> | null;
  if (!response.ok || !payload) throw new Error('Cashfree request failed.');
  return payload;
}


export function isVerifiedCashfreePaymentForOrder(
  payment: Record<string, unknown>,
  orderId: string,
  cfPaymentId: string,
  expectedAmount: unknown,
): boolean {
  const paymentAmount = Number(payment.payment_amount);
  const orderAmount = Number(payment.order_amount);
  const expected = Number(expectedAmount);
  return /^\d{1,20}$/.test(cfPaymentId)
    && payment.cf_payment_id === cfPaymentId
    && payment.order_id === orderId
    && payment.payment_status === 'SUCCESS'
    && payment.is_captured === true
    && payment.payment_currency === 'INR'
    && payment.order_currency === 'INR'
    && Number.isFinite(expected) && expected > 0
    // Invoice settlement follows the Cashfree order amount. Payment amount may include a separately collected service fee.
    && Number.isFinite(paymentAmount) && paymentAmount > 0
    && Number.isFinite(orderAmount) && Math.round(orderAmount * 100) === Math.round(expected * 100);
}

async function settleVerifiedCashfreePayment(pool: Pool, orderId: string, verifiedOrder: Record<string, unknown>, cfPaymentId?: string, existingClient?: PoolClient) {
  if (verifiedOrder.order_id !== orderId || verifiedOrder.order_status !== 'PAID'
    || verifiedOrder.order_currency !== 'INR') return { kind: 'not_paid' as const };
  const verifiedAmount = Number(verifiedOrder.order_amount);
  if (!Number.isFinite(verifiedAmount) || verifiedAmount <= 0) return { kind: 'invalid_amount' as const };

  const client = existingClient || await pool.connect();
  const ownsClient = !existingClient;
  try {
    await client.query('BEGIN');
    const paymentResult = await client.query(
      `SELECT p.id,p.invoice_id,p.booking_id,p.amount,p.status,p.metadata,i.total,i.payment_status
       FROM payment_records p JOIN invoices i ON i.id=p.invoice_id
       WHERE p.metadata->>'cashfreeOrderId'=$1 FOR UPDATE OF p,i`, [orderId]);
    const payment = paymentResult.rows[0];
    if (!payment) { await client.query('ROLLBACK'); return { kind: 'not_found' as const }; }
    if (Math.round(Number(payment.amount) * 100) !== Math.round(verifiedAmount * 100)) {
      await client.query('ROLLBACK'); return { kind: 'amount_mismatch' as const };
    }
    if (payment.status === 'Paid') {
      const currentMetadata = payment.metadata && typeof payment.metadata === 'object' && !Array.isArray(payment.metadata)
        ? payment.metadata as Record<string, unknown> : {};
      const primaryPaymentId = typeof currentMetadata.cashfreePaymentId === 'string'
        ? currentMetadata.cashfreePaymentId.trim() : '';
      const duplicatePaymentIds = Array.isArray(currentMetadata.cashfreeDuplicatePaymentIds)
        ? currentMetadata.cashfreeDuplicatePaymentIds.filter((value): value is string => typeof value === 'string')
        : [];
      const incomingPaymentId = typeof cfPaymentId === 'string' ? cfPaymentId.trim() : '';

      // A verification request may settle the order before its SUCCESS webhook supplies
      // the provider payment ID. Attach that first ID without counting the invoice twice.
      if (!incomingPaymentId || !primaryPaymentId || primaryPaymentId === incomingPaymentId) {
        if (incomingPaymentId && !primaryPaymentId) {
          const metadata = { ...currentMetadata, cashfreePaymentId: incomingPaymentId };
          await client.query(
            `UPDATE payment_records SET transaction_reference=COALESCE($2,transaction_reference),
             metadata=$3::jsonb,updated_at=now() WHERE id=$1`,
            [payment.id, incomingPaymentId, JSON.stringify(metadata)],
          );
        }
        await client.query('COMMIT');
        return { kind: 'already_paid' as const, invoiceId: payment.invoice_id };
      }

      // Distinct SUCCESS payment IDs for an already-paid order are separate payment
      // attempts. Persist each once for manual duplicate-payment/refund reconciliation;
      // never add the amount to the invoice or overwrite its primary transaction reference.
      if (!duplicatePaymentIds.includes(incomingPaymentId)) {
        const metadata = {
          ...currentMetadata,
          cashfreeDuplicatePaymentIds: [...duplicatePaymentIds, incomingPaymentId],
        };
        await client.query(
          `UPDATE payment_records SET metadata=$2::jsonb,updated_at=now() WHERE id=$1`,
          [payment.id, JSON.stringify(metadata)],
        );
        await client.query(
          `INSERT INTO audit_log (actor_user_id,action,entity_type,entity_id,metadata)
           VALUES (NULL,'payment.cashfree_duplicate_success_detected','payment_record',$1,$2::jsonb)`,
          [payment.id, JSON.stringify({
            invoiceId: payment.invoice_id,
            orderId,
            primaryCfPaymentId: primaryPaymentId,
            duplicateCfPaymentId: incomingPaymentId,
            amount: verifiedAmount,
          })],
        );
      }
      await client.query('COMMIT');
      return { kind: 'duplicate_payment' as const, invoiceId: payment.invoice_id };
    }
    // Only a Pending row may transition automatically to Paid. Paid rows are handled
    // above; Failed or any other local state must be reconciled manually rather than
    // silently overwritten by a later order-level PAID response.
    if (payment.status !== 'Pending') {
      await client.query('ROLLBACK');
      return { kind: 'invalid_payment_state' as const };
    }

    const paidResult = await client.query(
      `SELECT COALESCE(SUM(amount),0) AS paid FROM payment_records
       WHERE invoice_id=$1 AND status IN ('Paid','Partially Paid') AND id<>$2`,
      [payment.invoice_id, payment.id]);
    const alreadyPaid = Number(paidResult.rows[0].paid);
    const invoiceTotal = Number(payment.total);
    if (exceedsOutstandingBalance(verifiedAmount, invoiceTotal, alreadyPaid)) {
      await client.query('ROLLBACK'); return { kind: 'balance_mismatch' as const };
    }
    const newPaid = Math.round((alreadyPaid + verifiedAmount) * 100) / 100;
    const invoiceStatus = isFullyPaid(newPaid, invoiceTotal) ? 'Paid' : 'Partially Paid';
    const metadata = {
      ...(payment.metadata || {}),
      cashfreeVerifiedAt: new Date().toISOString(),
      ...(cfPaymentId ? { cashfreePaymentId: cfPaymentId } : {}),
    };
    await client.query(
      `UPDATE payment_records SET status='Paid',payment_mode='Cashfree',
       transaction_reference=COALESCE($2,transaction_reference),paid_at=now(),metadata=$3::jsonb,updated_at=now()
       WHERE id=$1`,
      [payment.id, cfPaymentId || null, JSON.stringify(metadata)]);
    await client.query(`UPDATE invoices SET payment_status=$2,updated_at=now() WHERE id=$1`,
      [payment.invoice_id, invoiceStatus]);

    let bookingPaidAmount = 0;
    let bookingPaymentStatus = invoiceStatus;
    if (payment.booking_id) {
      await lockBookingForCashfreeReconciliation(client, payment.booking_id);
      const totals = await client.query(
        `SELECT
          (SELECT COALESCE(SUM(amount),0) FROM payment_records WHERE booking_id=$1 AND status IN ('Paid','Partially Paid')) AS paid,
          (SELECT COALESCE(SUM(total),0) FROM invoices WHERE booking_id=$1) AS billed`,
        [payment.booking_id]);
      bookingPaidAmount = Number(totals.rows[0].paid);
      const billed = Number(totals.rows[0].billed);
      bookingPaymentStatus = isFullyPaid(bookingPaidAmount, billed)
        ? 'Paid' : bookingPaidAmount > 0 ? 'Partially Paid' : 'Unpaid';
      await client.query(`UPDATE bookings SET payment_status=$2,updated_at=now() WHERE id=$1`,
        [payment.booking_id, bookingPaymentStatus]);
    }
    await client.query(
      `INSERT INTO audit_log (actor_user_id,action,entity_type,entity_id,metadata)
       VALUES (NULL,'payment.cashfree_verified','payment_record',$1,$2::jsonb)`,
      [payment.id, JSON.stringify({ invoiceId: payment.invoice_id, orderId, amount: verifiedAmount, cfPaymentId: cfPaymentId || null })]);
    await client.query('COMMIT');
    return { kind: 'paid' as const, invoiceId: payment.invoice_id, invoiceStatus, invoicePaidAmount: newPaid, bookingPaidAmount, bookingPaymentStatus };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally { if (ownsClient) client.release(); }
}


/** Serialize checkout creation per invoice across all app instances. */
export async function acquireInvoiceCheckoutLock(pool: Pool, invoiceId: string): Promise<{ client: PoolClient; release: () => Promise<void> } | null> {
  const client = await pool.connect();
  let locked = false;
  try {
    const result = await client.query(
      "SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS locked",
      [`klickkar:cashfree-checkout:${invoiceId}`],
    );
    locked = result.rows[0]?.locked === true;
    if (!locked) {
      client.release();
      return null;
    }
    let released = false;
    return {
      client,
      release: async () => {
        if (released) return;
        released = true;
        try {
          await client.query(
            "SELECT pg_advisory_unlock(hashtextextended($1, 0))",
            [`klickkar:cashfree-checkout:${invoiceId}`],
          );
        } finally {
          client.release();
        }
      },
    };
  } catch (error) {
    if (locked) {
      await client.query(
        "SELECT pg_advisory_unlock(hashtextextended($1, 0))",
        [`klickkar:cashfree-checkout:${invoiceId}`],
      ).catch(() => undefined);
    }
    client.release();
    throw error;
  }
}

export function createCashfreeRouter(pool: Pool | null): Router {
  const router = Router();
  router.use((_req: Request, res: Response, next: (error?: unknown) => void) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  if (!pool) {
    router.all('*', (_req, res) => res.status(503).json({ error: 'Payment service unavailable.' }));
    return router;
  }

  router.post('/orders', requireAuthenticated(pool), async (req: Request, res: Response) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
    const user = res.locals.authUser;
    if (user.role !== 'customer') return res.status(403).json({ error: 'Customer sign-in is required to pay an invoice.' });
    const invoiceId = typeof req.body?.invoiceId === 'string' ? req.body.invoiceId.trim() : '';
    if (!UUID.test(invoiceId)) return res.status(400).json({ error: 'A valid invoice is required.' });
    if (await isSharedRateLimited(pool, req, 'cashfree:orders', 15 * 60 * 1000, 10)) {
      return res.status(429).json({ error: 'Too many checkout attempts. Please try again later.' });
    }
    const config = cashfreeConfig();
    if (!config) return res.status(503).json({ error: 'Online checkout is not enabled for this environment yet.' });

    let checkoutLock: { client: PoolClient; release: () => Promise<void> } | null = null;
    let transactionOpen = false;
    try {
      checkoutLock = await acquireInvoiceCheckoutLock(pool, invoiceId);
      if (!checkoutLock) {
        return res.status(409).json({ error: 'A checkout for this invoice is already being prepared. Please retry shortly.' });
      }
      const db = checkoutLock.client;
      await db.query('BEGIN');
      transactionOpen = true;
      const respond = async (status: number, body: Record<string, unknown>, commit = false) => {
        if (transactionOpen) {
          await db.query(commit ? 'COMMIT' : 'ROLLBACK');
          transactionOpen = false;
        }
        return res.status(status).json(body);
      };
      const persistPaymentSession = async (paymentId: string, orderId: string, sessionId: string) => {
        await db.query('BEGIN');
        transactionOpen = true;
        try {
          const update = await db.query(
            `UPDATE payment_records
             SET metadata=COALESCE(metadata,'{}'::jsonb) || $2::jsonb,updated_at=now()
             WHERE id=$1 AND metadata->>'cashfreeOrderId'=$3`,
            [paymentId, JSON.stringify({ cashfreePaymentSessionId: sessionId }), orderId],
          );
          if (update.rowCount !== 1) throw new Error('Cashfree payment record could not be updated.');
          await db.query('COMMIT');
          transactionOpen = false;
        } catch (error) {
          await db.query('ROLLBACK').catch(() => undefined);
          transactionOpen = false;
          throw error;
        }
      };
      const invoiceResult = await db.query(
        `SELECT i.id,i.invoice_number,i.booking_id,i.total,i.customer_user_id,i.status,i.payment_status,
          COALESCE(i.metadata->>'customerPhone',b.customer_phone,u.phone,'') AS customer_phone
         FROM invoices i LEFT JOIN bookings b ON b.id=i.booking_id
         LEFT JOIN user_accounts u ON u.id=i.customer_user_id
         WHERE i.id=$1 AND i.customer_user_id=$2 LIMIT 1 FOR UPDATE OF i`,
        [invoiceId, user.id]);
      const invoice = invoiceResult.rows[0];
      if (!invoice) return await respond(404, { error: 'Invoice not found for this customer account.' });
      if (invoice.status !== 'Issued' || invoice.payment_status === 'Paid') {
        return await respond(409, { error: 'Only an issued invoice with an outstanding balance can be paid online.' });
      }
      const pendingResult = await db.query(
        `SELECT id,amount,idempotency_key,metadata FROM payment_records
         WHERE invoice_id=$1 AND payment_mode='Cashfree' AND status='Pending'
         ORDER BY created_at DESC LIMIT 1`, [invoiceId]);
      const pendingPayment = pendingResult.rows[0];
      if (pendingPayment) {
        const pendingOrderId = String(pendingPayment.metadata?.cashfreeOrderId || '');
        const pendingSessionId = String(pendingPayment.metadata?.cashfreePaymentSessionId || '');
        const pendingAction = resolvePendingCashfreeOrderAction(pendingOrderId, pendingSessionId, null);
        if (pendingAction === 'missing_order') {
          return await respond(409, {
            error: 'An earlier payment attempt needs verification before another checkout can start. Please contact support.',
          });
        }

        // A gateway order may exist even if the previous HTTP response timed out.
        // Replay only with the original committed UUID and exact original request body.
        const savedRequest = readPersistedCashfreeOrderRequest(
          pendingPayment.metadata, pendingOrderId, pendingPayment.amount,
        );
        const savedIdempotencyKey = typeof pendingPayment.idempotency_key === 'string'
          ? pendingPayment.idempotency_key : '';
        if (!pendingSessionId && UUID.test(savedIdempotencyKey) && savedRequest) {
          // Finish the invoice row transaction before making the network request. The advisory lock
          // is session-scoped and remains held on this connection.
          await db.query('COMMIT');
          transactionOpen = false;
          const retriedOrder = await cashfreeFetch(config, '/orders', {
            method: 'POST',
            headers: { 'x-idempotency-key': savedIdempotencyKey },
            body: JSON.stringify(savedRequest),
          });
          if (retriedOrder.order_id !== pendingOrderId
            || typeof retriedOrder.payment_session_id !== 'string' || !retriedOrder.payment_session_id) {
            return res.status(502).json({
              error: 'The earlier checkout is still being verified. Please retry shortly or contact support.',
            });
          }
          await persistPaymentSession(String(pendingPayment.id), pendingOrderId, retriedOrder.payment_session_id);
          return res.status(200).json({
            orderId: pendingOrderId, paymentSessionId: retriedOrder.payment_session_id,
            environment: config.environment, reused: true,
          });
        }

        const existingOrder = await cashfreeFetch(config, `/orders/${encodeURIComponent(pendingOrderId)}`, { method: 'GET' });
        const recoveredSessionId = pendingSessionId
          || (typeof existingOrder.payment_session_id === 'string' ? existingOrder.payment_session_id : '');
        const action = resolvePendingCashfreeOrderAction(
          pendingOrderId, recoveredSessionId, existingOrder.order_status,
          existingOrder.order_id, existingOrder.order_currency, existingOrder.order_amount, pendingPayment.amount,
        );
        if (action === 'settle') {
          await db.query('COMMIT');
          transactionOpen = false;
          const settlement = await settleVerifiedCashfreePayment(pool, pendingOrderId, existingOrder, undefined, db);
          if (!isCashfreeSettlementConfirmed(settlement.kind)) {
            return await respond(409, {
              error: 'Cashfree reports this checkout as paid, but KlickKar could not reconcile it safely. Please contact support before retrying.',
            }, true);
          }
          return await respond(409, { error: 'This invoice payment has already completed. Refresh your invoice to see the verified status.' }, true);
        }
        if (action === 'reuse') {
          if (!pendingSessionId && recoveredSessionId) {
            await db.query('COMMIT');
            transactionOpen = false;
            await persistPaymentSession(String(pendingPayment.id), pendingOrderId, recoveredSessionId);
          }
          return await respond(200, {
            orderId: pendingOrderId, paymentSessionId: recoveredSessionId,
            environment: config.environment, reused: true,
          }, true);
        }
        if (action === 'reconcile') {
          return await respond(409, {
            error: 'An earlier checkout could not be safely verified. Please contact support before starting another payment attempt.',
          });
        }
        await db.query(`UPDATE payment_records SET status='Failed',updated_at=now() WHERE id=$1 AND status='Pending'`,
          [pendingPayment.id]);
      }
      const paidResult = await db.query(
        `SELECT COALESCE(SUM(amount),0) AS paid FROM payment_records
         WHERE invoice_id=$1 AND status IN ('Paid','Partially Paid')`, [invoiceId]);
      const outstanding = Math.round((Number(invoice.total) - Number(paidResult.rows[0].paid)) * 100) / 100;
      if (!Number.isFinite(outstanding) || outstanding <= 0) return await respond(409, { error: 'No outstanding invoice balance remains.' });
      if (!isCashfreeINROrderAmountSupported(outstanding)) {
        return await respond(409, {
          error: 'Cashfree online checkout requires a minimum outstanding INR balance of ₹1.00. Please contact KlickKar support for assistance.',
        });
      }
      const phone = String(invoice.customer_phone || '').replace(/[^0-9]/g, '').slice(-10);
      if (!/^\d{10}$/.test(phone)) return await respond(400, { error: 'A valid 10-digit customer phone number is required on the account.' });

      const orderId = `kk_${Date.now()}_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const idempotencyKey = randomUUID();
      const baseUrl = config.publicUrl;
      // Persist a minimal, exact request snapshot so retries cannot drift when account details change.
      const orderRequest = {
        order_id: orderId,
        order_amount: outstanding,
        order_currency: 'INR',
        customer_details: {
          customer_id: String(user.id),
          customer_phone: phone,
        },
        order_expiry_time: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        order_meta: {
          return_url: `${baseUrl}/?cashfree_order_id={order_id}`,
          notify_url: `${baseUrl}/api/cashfree/webhook`,
        },
        order_note: `KlickKar invoice ${String(invoice.invoice_number)}`,
      };
      const paymentId = randomUUID();
      const receiptNumber = `KK-REC-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${randomUUID().slice(0,8).toUpperCase()}`;
      await db.query(
        `INSERT INTO payment_records
          (id,receipt_number,booking_id,invoice_id,customer_user_id,amount,currency,payment_mode,status,
           idempotency_key,metadata)
         VALUES ($1,$2,$3,$4,$5,$6,'INR','Cashfree','Pending',$7,$8::jsonb)`,
        [paymentId, receiptNumber, invoice.booking_id, invoiceId, user.id, outstanding,
          idempotencyKey, JSON.stringify({
            cashfreeOrderId: orderId, cashfreeCreateOrderPayload: orderRequest,
            invoiceNumber: invoice.invoice_number, gateway: 'Cashfree',
          })]);
      // Commit the stable order ID, exact payload and UUID before the outbound gateway request.
      // The session-level invoice advisory lock remains held after this row transaction commits.
      await db.query('COMMIT');
      transactionOpen = false;

      const order = await cashfreeFetch(config, '/orders', {
        method: 'POST',
        headers: { 'x-idempotency-key': idempotencyKey },
        body: JSON.stringify(orderRequest),
      });
      if (order.order_id !== orderId || typeof order.payment_session_id !== 'string' || !order.payment_session_id) {
        return res.status(502).json({ error: 'Cashfree did not return a valid checkout session.' });
      }
      await persistPaymentSession(paymentId, orderId, order.payment_session_id);
      return res.status(201).json({
        orderId, paymentSessionId: order.payment_session_id,
        environment: config.environment,
      });
    } catch (error) {
      console.error('Cashfree order creation failed:', error instanceof Error ? error.name : 'UnknownError');
      // Roll back only an active row transaction. A committed Pending order survives gateway timeouts.
      if (checkoutLock && transactionOpen) {
        await checkoutLock.client.query('ROLLBACK').catch(() => undefined);
        transactionOpen = false;
      }
      return res.status(502).json({ error: 'Could not start online checkout. No payment was recorded as successful.' });
    } finally {
      await checkoutLock?.release().catch(() => undefined);
    }
  });

  router.post('/verify/:orderId', (req: Request, res: Response, next) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
    next();
  }, requireAuthenticated(pool), async (req: Request, res: Response) => {
    const orderId = typeof req.params.orderId === 'string' ? req.params.orderId : '';
    if (!/^kk_\d{10,16}_[a-f0-9]{16}$/.test(orderId)) return res.status(400).json({ error: 'Invalid payment order reference.' });
    if (await isSharedRateLimited(pool, req, 'cashfree:verify', 10 * 60 * 1000, 30)) {
      return res.status(429).json({ error: 'Too many payment verification requests. Please try again later.' });
    }
    try {
      const ownership = await pool.query(
        `SELECT p.id FROM payment_records p JOIN invoices i ON i.id=p.invoice_id
         WHERE p.metadata->>'cashfreeOrderId'=$1 AND i.customer_user_id=$2 LIMIT 1`,
        [orderId, res.locals.authUser.id]);
      if (!ownership.rows[0] && res.locals.authUser.role !== 'admin') {
        return res.status(404).json({ error: 'Payment order not found for this account.' });
      }
      const config = cashfreeConfig();
      if (!config) return res.status(503).json({ error: 'Online checkout is not enabled for this environment.' });
      const order = await cashfreeFetch(config, `/orders/${encodeURIComponent(orderId)}`, { method: 'GET' });
      const payment = await settleVerifiedCashfreePayment(pool, orderId, order);
      return res.json({
        orderId,
        status: cashfreeVerificationStatus(payment.kind, order.order_status),
        verification: payment.kind,
      });
    } catch (error) {
      console.error('Cashfree order verification failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(502).json({ error: 'Payment status could not be verified yet. Please check again shortly.' });
    }
  });

  router.post('/webhook', async (req: AuthRequest, res: Response) => {
    const config = cashfreeConfig();
    if (!config) return res.status(503).end();
    const signature = req.get('x-webhook-signature') || '';
    const timestamp = req.get('x-webhook-timestamp') || '';
    if (!isCashfreeWebhookTimestampFresh(timestamp)
      || !req.rawBody || !verifyCashfreeWebhookSignature(signature, timestamp, req.rawBody, config.secretKey)) {
      return res.status(401).json({ error: 'Invalid webhook signature.' });
    }
    const payload = req.body as Record<string, any>;
    // Only the explicit success event may enter the payment-verification path.
    if (payload?.type !== 'PAYMENT_SUCCESS_WEBHOOK') {
      return res.status(200).json({ received: true });
    }
    const orderId = payload?.data?.order?.order_id;
    const paymentStatus = payload?.data?.payment?.payment_status;
    const cfPaymentId = payload?.data?.payment?.cf_payment_id;
    if (typeof orderId !== 'string' || !/^kk_\d{10,16}_[a-f0-9]{16}$/.test(orderId)) return res.status(400).end();
    if (paymentStatus !== 'SUCCESS') return res.status(200).json({ received: true });
    if (typeof cfPaymentId !== 'string' || !/^\d{1,20}$/.test(cfPaymentId)) {
      return res.status(409).json({ received: false });
    }
    try {
      const verifiedOrder = await cashfreeFetch(config, `/orders/${encodeURIComponent(orderId)}`, { method: 'GET' });
      const verifiedPayment = await cashfreeFetch(
        config,
        `/orders/${encodeURIComponent(orderId)}/payments/${encodeURIComponent(cfPaymentId)}`,
        { method: 'GET' },
      );
      if (!isVerifiedCashfreePaymentForOrder(verifiedPayment, orderId, cfPaymentId, verifiedOrder.order_amount)) {
        console.error('Cashfree webhook payment ID did not match verified order details.');
        return res.status(409).json({ received: false });
      }
      const result = await settleVerifiedCashfreePayment(pool, orderId, verifiedOrder, cfPaymentId);
      if (cashfreeWebhookShouldRetrySettlement(result.kind)) {
        console.error('Cashfree webhook could not settle verified order:', result.kind);
        return res.status(409).json({ received: false });
      }
      return res.status(200).json({
        received: true,
        ...(result.kind === 'duplicate_payment' ? { duplicatePaymentDetected: true } : {}),
      });
    } catch (error) {
      console.error('Cashfree webhook processing failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(500).json({ received: false });
    }
  });

  return router;
}
