import assert from 'node:assert/strict';
import test from 'node:test';
import { createHmac } from 'node:crypto';
import express from 'express';
import { createCashfreeRouter, verifyCashfreeWebhookSignature } from '../src/server/cashfreeRoutes.ts';

test('Cashfree webhook signature verifies timestamp plus exact raw body', () => {
  const secret = 'sandbox-test-secret';
  const timestamp = '1766000000000';
  const rawBody = Buffer.from('{"type":"PAYMENT_SUCCESS_WEBHOOK","data":{"order":{"order_id":"kk_1766000000000_abcdef0123456789"}}}');
  const signature = createHmac('sha256', secret).update(timestamp).update(rawBody).digest('base64');
  assert.equal(verifyCashfreeWebhookSignature(signature, timestamp, rawBody, secret), true);
  assert.equal(verifyCashfreeWebhookSignature(signature, timestamp, Buffer.from(rawBody.toString() + ' '), secret), false);
  assert.equal(verifyCashfreeWebhookSignature(signature, 'bad-timestamp', rawBody, secret), false);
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
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
