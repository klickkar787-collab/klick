import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

import { getSuggestedAdvanceAmount, validateManualPaymentAmount } from '../src/utils/paymentAmountValidation.ts';
import { isCashOnSiteAvailable } from '../src/utils/cashOnSiteAvailability.ts';
import { exceedsOutstandingBalance } from '../src/utils/money.ts';

test('suggested advance is capped at the remaining invoice balance', () => {
  assert.equal(getSuggestedAdvanceAmount(1_000, 4_000), 1_000);
  assert.equal(getSuggestedAdvanceAmount(7_000, 4_000), 4_000);
  assert.equal(getSuggestedAdvanceAmount(499.99, 4_000), 0);
  assert.equal(getSuggestedAdvanceAmount(500, 200), 500);
  assert.equal(getSuggestedAdvanceAmount(600, 200), 500);
  assert.equal(getSuggestedAdvanceAmount(0, 4_000), 0);
  assert.equal(getSuggestedAdvanceAmount(Number.NaN, 4_000), 0);
});

test('payment modal uses the capped advance amount in both the card and selected form value', async () => {
  const source = await readFile(new URL('../src/components/payment/PaymentModal.tsx', import.meta.url), 'utf8');
  assert.match(source, /const suggestedAdvanceAmount = getSuggestedAdvanceAmount\(balanceDue, defaultAdvance\)/);
  assert.match(source, /setCustomAmount\(String\(suggestedAdvanceAmount\)\)/);
  assert.match(source, /formatINR\(suggestedAdvanceAmount\)/);
  assert.match(source, /disabled=\{isProcessing \|\| suggestedAdvanceAmount <= 0\}/);
  assert.match(source, /Balance below ₹500; select Full Payment/);
});

test('manual advance payments require at least ₹500 and cannot exceed the balance', () => {
  assert.equal(validateManualPaymentAmount(500, 2_000, 'Advance Payment'), null);
  assert.equal(validateManualPaymentAmount(500, 2_000, 'Part Payment'), null);
  assert.match(validateManualPaymentAmount(499.99, 2_000, 'Advance Payment') || '', /at least ₹500/);
  assert.match(validateManualPaymentAmount(499.99, 2_000, 'Part Payment') || '', /at least ₹500/);
  assert.match(validateManualPaymentAmount(2_000.01, 2_000, 'Advance Payment') || '', /cannot exceed/);
});

test('full payment permits a sub-₹500 balance only when the exact balance is entered', () => {
  assert.equal(validateManualPaymentAmount(499.99, 499.99, 'Full Payment'), null);
  assert.match(validateManualPaymentAmount(499.98, 499.99, 'Full Payment') || '', /exact outstanding/);
  assert.match(validateManualPaymentAmount(500, 499.99, 'Full Payment') || '', /cannot exceed/);
});

test('manual payment rejects non-finite, zero, negative and invalid balances', () => {
  for (const amount of [Number.NaN, Number.POSITIVE_INFINITY, 0, -1]) {
    assert.ok(validateManualPaymentAmount(amount, 1_000, 'Advance Payment'));
  }
  for (const balance of [Number.NaN, Number.POSITIVE_INFINITY, 0, -1]) {
    assert.ok(validateManualPaymentAmount(500, balance, 'Advance Payment'));
  }
});

test('manual payment compares amounts at paise precision', () => {
  assert.equal(validateManualPaymentAmount(500.01, 500.01, 'Advance Payment'), null);
  assert.match(validateManualPaymentAmount(500.02, 500.01, 'Advance Payment') || '', /cannot exceed/);
});

test('payment balance checks reject even a one-paise overpayment', () => {
  assert.equal(exceedsOutstandingBalance(100, 1_000, 900), false);
  assert.equal(exceedsOutstandingBalance(100.01, 1_000, 900), true);
  assert.equal(exceedsOutstandingBalance(0.01, 1, 0.99), false);
  assert.equal(exceedsOutstandingBalance(0.02, 1, 0.99), true);
  assert.equal(exceedsOutstandingBalance(10, 100, 101), true);
});

test('local payment creation and confirmation use exact paise balance checks', async () => {
  const source = await readFile(new URL('../src/context/AppContext.tsx', import.meta.url), 'utf8');
  assert.match(source, /exceedsOutstandingBalance\(paymentData\.amount, paymentData\.totalBillAmount, alreadyPaid\)/);
  assert.match(source, /exceedsOutstandingBalance\(paymentData\.amount, linkedInvoice\.grandTotal, alreadyPaid\)/);
  assert.match(source, /exceedsOutstandingBalance\(payment\.amount, linkedInvoice\.grandTotal, alreadyPaid\)/);
  assert.match(source, /exceedsOutstandingBalance\(payment\.amount, payment\.totalBillAmount, alreadyPaid\)/);
  assert.doesNotMatch(source, /outstanding \+ 0\.01/);
});

test('payment modal resets invoice-specific form state for each new payment session', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/components/payment/PaymentModal.tsx', import.meta.url), 'utf8');

  assert.match(source, /useEffect\(\(\) => \{\s*if \(!activePaymentModal\?\.isOpen\) return;/);
  assert.match(source, /setPaymentPlan\('Advance Payment'\);/);
  assert.match(source, /setPaymentMode\(currentUser\?\.role === 'customer' \? 'Pay Now \(Online\)' : 'Bank Transfer'\);/);
  for (const reset of [
    "setCustomAmount('');",
    "setTransactionRef('');",
    "setBankName('Kotak Mahindra Bank');",
    "setPaymentNotes('');",
    "setCopiedField(null);",
    "setPaymentError('');",
  ]) assert.ok(source.includes(reset), `Expected new payment sessions to reset ${reset}`);
  assert.match(source, /\}, \[activePaymentModal\?\.idempotencyKey, activePaymentModal\?\.isOpen, currentUser\?\.role\]\);/);
});

test('payment modal cannot be dismissed while a payment request is processing', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/components/payment/PaymentModal.tsx', import.meta.url), 'utf8');
  assert.match(source, /onClick=\{closePaymentModal\}\s+disabled=\{isProcessing\}\s+aria-label="Close payment"/);
});


test('payment modal freezes payment details and method controls while a request is processing', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/components/payment/PaymentModal.tsx', import.meta.url), 'utf8');
  assert.ok(source.includes("disabled={isProcessing || paymentMode === 'Pay Now (Online)' || paymentPlan === 'Full Payment'}"));
  assert.ok(source.includes('disabled={isProcessing || isDisabled || Boolean(m.disabled)}'));
  assert.equal(source.split('onChange={(e) => setTransactionRef(e.target.value)}').length - 1, 2);
  assert.ok(source.includes('onChange={(e) => setTransactionRef(e.target.value)}\n                    disabled={isProcessing}\n                    placeholder="e.g. KKBKH2629410182"'));
  assert.ok(source.includes('disabled={isProcessing}'), 'Editable payment details and copy actions should be disabled during submission');
  assert.ok(source.includes('disabled={isProcessing || !invoice'), 'Submit action should remain disabled during submission');
});

test('Cash on Site is available only when enabled with a positive finite collection limit', () => {
  assert.equal(isCashOnSiteAvailable(true, 20_000), true);
  assert.equal(isCashOnSiteAvailable(true, undefined), true);
  assert.equal(isCashOnSiteAvailable(false, 20_000), false);
  assert.equal(isCashOnSiteAvailable(undefined, 20_000), false);
  assert.equal(isCashOnSiteAvailable(true, 0), false);
  assert.equal(isCashOnSiteAvailable(true, -1), false);
  assert.equal(isCashOnSiteAvailable(true, Number.NaN), false);
  assert.equal(isCashOnSiteAvailable(true, Number.POSITIVE_INFINITY), false);
});


test('payment modal exposes accessible dialog semantics and a labelled heading', async () => {
  const source = await readFile(new URL('../src/components/payment/PaymentModal.tsx', import.meta.url), 'utf8');
  assert.match(source, /role="dialog"/);
  assert.match(source, /aria-modal="true"/);
  assert.match(source, /aria-labelledby="payment-modal-title"/);
  assert.match(source, /id="payment-modal-title"/);
});

test('payment receipt modal exposes accessible dialog and close-button labels', async () => {
  const source = await readFile(new URL('../src/components/payment/ReceiptModal.tsx', import.meta.url), 'utf8');
  assert.match(source, /role="dialog"/);
  assert.match(source, /aria-modal="true"/);
  assert.match(source, /aria-labelledby="payment-receipt-title"/);
  assert.match(source, /id="payment-receipt-title"/);
  assert.match(source, /aria-label="Close payment receipt"/);
});

test('database-backed receipts include the invoice total and cumulative paid balance', async () => {
  const { readFile } = await import('node:fs/promises');
  const [workflow, context, receipt] = await Promise.all([
    readFile(new URL('../src/server/workflowRoutes.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/context/AppContext.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/payment/ReceiptModal.tsx', import.meta.url), 'utf8'),
  ]);
  assert.equal(workflow.split('i.total AS invoice_total').length - 1, 2, 'Admin and customer snapshots should both return invoice totals');
  assert.ok(workflow.split('AS invoice_paid_amount').length - 1 >= 2, 'Admin and customer snapshots should both return cumulative successful payments');
  assert.match(context, /totalBillAmount: row\.invoice_total !== null/);
  assert.match(context, /Number\(row\.invoice_total\) - Number\(row\.invoice_paid_amount/);
  assert.match(receipt, /receipt\.totalBillAmount > 0/);
  assert.match(receipt, /Total Order Value:/);
  assert.match(receipt, /Balance Due/);
});


test('receipt only claims funds were received for confirmed payment statuses', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/components/payment/ReceiptModal.tsx', import.meta.url), 'utf8');
  assert.match(source, /receipt\.status === 'Paid' \|\| receipt\.status === 'Partially Paid'/);
  assert.match(source, /Pending: 'Awaiting Confirmation'/);
  assert.match(source, /Failed: 'Payment Failed'/);
  assert.match(source, /Refunded: 'Refunded'/);
  assert.match(source, /isConfirmedPayment \? 'Payment Received' : paymentStatusLabel\[receipt\.status\]/);
  assert.match(source, /\{isConfirmedPayment && <CheckCircle2/);
  assert.doesNotMatch(source, /<span>Verified & Credited<\/span>/);
});
