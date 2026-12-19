import assert from 'node:assert/strict';
import test from 'node:test';
import { parseLeadConversionInput, parsePaymentInput, parseQuoteInput } from '../src/server/workflowRoutes.ts';

test('accepts a configured service mapping', () => {
  assert.deepEqual(
    parseLeadConversionInput({ serviceName: 'Gate Automation', serviceCategory: 'Automation' }),
    { serviceName: 'Gate Automation', serviceCategory: 'Automation' },
  );
});

test('rejects missing service mapping fields', () => {
  assert.equal(parseLeadConversionInput({ serviceName: 'Gate Automation' }), null);
  assert.equal(parseLeadConversionInput({ serviceCategory: 'Automation' }), null);
});

test('rejects arrays and non-object payloads', () => {
  assert.equal(parseLeadConversionInput([]), null);
  assert.equal(parseLeadConversionInput('Gate Automation'), null);
  assert.equal(parseLeadConversionInput(null), null);
});

test('trims service mapping and enforces bounded field lengths', () => {
  assert.deepEqual(
    parseLeadConversionInput({ serviceName: ' Gate Automation ', serviceCategory: ' Automation ' }),
    { serviceName: 'Gate Automation', serviceCategory: 'Automation' },
  );
  assert.equal(parseLeadConversionInput({ serviceName: 'x'.repeat(181), serviceCategory: 'Automation' }), null);
});

test('quotation parser recalculates totals and GST from bounded item inputs', () => {
  const quote = parseQuoteInput({
    bookingId: '123e4567-e89b-42d3-a456-426614174000',
    validUntil: '2099-01-01',
    serviceCategory: 'Fabrication',
    placeOfSupply: '09-Uttar Pradesh',
    items: [{ description: 'Fabrication work', hsnSac: '7308', quantity: 2, unit: 'unit', unitPrice: 100, type: 'labour' }],
    discount: 20,
    gstRate: 18,
    terms: ['Payment as agreed'],
    status: 'Sent',
  });
  assert.equal(quote?.subtotal, 200);
  assert.equal(quote?.grandTotal, 212.4);
  assert.equal(quote?.cgstAmount, 16.2);
  assert.equal(quote?.sgstAmount, 16.2);
  assert.equal(quote?.status, 'Sent');
});

test('quotation parser rejects invalid dates, totals, and malformed items', () => {
  const base = {
    bookingId: '123e4567-e89b-42d3-a456-426614174000',
    validUntil: '2099-01-01',
    serviceCategory: 'Fabrication',
    placeOfSupply: '09-Uttar Pradesh',
    items: [{ description: 'Fabrication work', hsnSac: '7308', quantity: 2, unit: 'unit', unitPrice: 100, type: 'labour' }],
    discount: 0, gstRate: 18, terms: [],
  };
  assert.equal(parseQuoteInput({ ...base, validUntil: '2099-02-30' }), null);
  assert.equal(parseQuoteInput({ ...base, discount: 300 }), null);
  assert.equal(parseQuoteInput({ ...base, items: [{ ...base.items[0], quantity: -1 }] }), null);
  assert.equal(parseQuoteInput({ ...base, gstRate: 40 }), null);
});

test('payment parser accepts only confirmed invoice payments with idempotency keys', () => {
  const input = {
    invoiceId: '123e4567-e89b-42d3-a456-426614174000',
    amount: 500,
    paymentMode: 'UPI',
    transactionReference: 'UTR-12345',
    idempotencyKey: '123e4567-e89b-42d3-a456-426614174001',
    status: 'Paid',
  };
  assert.equal(parsePaymentInput(input)?.amount, 500);
  assert.equal(parsePaymentInput({ ...input, status: 'Pending' }), null);
  assert.equal(parsePaymentInput({ ...input, amount: -10 }), null);
  assert.equal(parsePaymentInput({ ...input, idempotencyKey: 'bad-key' }), null);
  assert.equal(parsePaymentInput({ ...input, paymentMode: 'Pay Now (Online)' }), null);
});
