import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { paginatePdfItems } from '../src/utils/pdfGenerator.ts';
import { getConfirmedInvoiceReceipts } from '../src/utils/paymentDisplay.ts';
import type { PaymentRecord } from '../src/types/index.ts';
import { getInvoiceGstDisplayType } from '../src/utils/gstHelper.ts';
import { CASHFREE_RETURN_MAX_ATTEMPTS, CASHFREE_RETURN_RETRY_DELAY_MS, getCashfreeReturnAction } from '../src/utils/cashfreeReturn.ts';


test('customer receipt selection includes only confirmed payments for the requested invoice', () => {
  const payments = [
    { id: 'paid', invoiceId: 'invoice-1', status: 'Paid' },
    { id: 'partial', invoiceId: 'invoice-1', status: 'Partially Paid' },
    { id: 'pending', invoiceId: 'invoice-1', status: 'Pending' },
    { id: 'failed', invoiceId: 'invoice-1', status: 'Failed' },
    { id: 'other-invoice', invoiceId: 'invoice-2', status: 'Paid' },
  ] as unknown as PaymentRecord[];

  assert.deepEqual(
    getConfirmedInvoiceReceipts(payments, 'invoice-1').map((payment) => payment.id),
    ['paid', 'partial'],
  );
  assert.deepEqual(getConfirmedInvoiceReceipts(payments, 'invoice-missing'), []);
});

test('invoice PDF row pagination reserves space for totals and sign-off on the final page', () => {
  const items = Array.from({ length: 40 }, (_, index) => ({ id: index + 1 }));
  const pages = paginatePdfItems(items, 104, 34, 10, 190);
  assert.deepEqual(pages.map((page) => page.length), [8, 15, 15, 2]);
  assert.deepEqual(pages.flat(), items, 'Every invoice line must remain present and in original order.');
});

test('quotation PDF row pagination reserves space for totals and bank details on the final page', () => {
  const items = Array.from({ length: 40 }, (_, index) => ({ id: index + 1 }));
  const pages = paginatePdfItems(items, 96, 34, 10, 200);
  assert.deepEqual(pages.map((page) => page.length), [10, 16, 14]);
  assert.deepEqual(pages.flat(), items, 'Every quotation line must remain present and in original order.');
});

test('PDF row pagination handles empty and short documents without creating blank continuation pages', () => {
  assert.deepEqual(paginatePdfItems([], 104, 34, 10, 190), [[]]);
  const shortItems = ['one', 'two', 'three'];
  assert.deepEqual(paginatePdfItems(shortItems, 104, 34, 10, 190), [shortItems]);
});

test('invoice and quotation PDF renderers apply their pagination plans with continuation headers', async () => {
  const source = await readFile(new URL('../src/utils/pdfGenerator.ts', import.meta.url), 'utf8');

  assert.ok(source.includes('paginatePdfItems(invoice.items, 104, 34, 10, 190)'));
  assert.ok(source.includes('paginatePdfItems(quote.items, 96, 34, 10, 200)'));
  assert.ok(source.includes('if (pageIndex > 0) doc.addPage();'));
  assert.ok(source.includes('drawInvoiceItemsHeader(pageIndex > 0);'));
  assert.ok(source.includes('drawQuotationItemsHeader(pageIndex > 0);'));
  assert.ok(source.includes('TAX INVOICE (CONTINUED)'));
  assert.ok(source.includes('QUOTATION (CONTINUED)'));
});


test('invoice PDF does not assume Uttar Pradesh as the place of supply when missing', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/utils/pdfGenerator.ts', import.meta.url), 'utf8');

  assert.ok(source.includes("doc.text(invoice.placeOfSupply || 'Not specified', 150, 42);"));
  assert.ok(!source.includes("invoice.placeOfSupply || '09-Uttar Pradesh'"));
});

test('invoice GST display classification follows validated place of supply, including zero-rated invoices', () => {
  assert.equal(getInvoiceGstDisplayType('09-Uttar Pradesh'), 'CGST_SGST');
  assert.equal(getInvoiceGstDisplayType('07-Delhi'), 'IGST');
  assert.equal(getInvoiceGstDisplayType(''), 'UNKNOWN');
  assert.equal(getInvoiceGstDisplayType('99-Unknown'), 'UNKNOWN');
  assert.equal(getInvoiceGstDisplayType(undefined), 'UNKNOWN');
});


test('invoice and receipt print actions isolate the printable document from the app UI', async () => {
  const [styles, invoice, receipt] = await Promise.all([
    readFile(new URL('../src/index.css', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/invoicing/GSTInvoiceModal.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/payment/ReceiptModal.tsx', import.meta.url), 'utf8'),
  ]);

  assert.match(styles, /body \*\s*\{\s*visibility: hidden !important;/);
  assert.match(styles, /\.print-only-container,\s*\.print-only-container \*\s*\{\s*visibility: visible !important;/);
  assert.match(styles, /\.print-only-container\s*\{[\s\S]*?position: fixed !important;/);
  assert.match(invoice, /id="printable-invoice"\s+ref=\{printRef\}\s+className="print-only-container[^"]*"/);
  assert.match(receipt, /id="payment-receipt-print-area" className="print-only-container/);
});

test('invoice modal uses the same validated GST classification as the PDF', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/components/invoicing/GSTInvoiceModal.tsx', import.meta.url), 'utf8');

  assert.ok(source.includes('getInvoiceGstDisplayType(selectedInvoice.placeOfSupply)'));
  assert.ok(source.includes("gstDisplayType === 'IGST'"));
  assert.ok(source.includes('tax type not specified'));
  assert.ok(!source.includes("selectedInvoice.placeOfSupply?.startsWith('09')"));
});


test('customer invoices expose receipt actions only through the confirmed-payment selector', async () => {
  const source = await readFile(new URL('../src/components/customer/CustomerPortal.tsx', import.meta.url), 'utf8');
  assert.ok(source.includes('getConfirmedInvoiceReceipts(payments, inv.id)'));
  assert.ok(source.includes('setActiveReceipt(receipt)'));
  assert.ok(source.includes('aria-label={`View receipt ${receipt.receiptNumber}`}'));
});

test('application mounts payment and receipt modals from shared workflow state', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');

  assert.ok(source.includes("import('./components/payment/PaymentModal')"));
  assert.ok(source.includes("import('./components/payment/ReceiptModal')"));
  assert.ok(source.includes('activePaymentModal?.isOpen &&'));
  assert.ok(source.includes('<PaymentModal />'));
  assert.ok(source.includes('activeReceipt &&'));
  assert.ok(source.includes('<ReceiptModal receipt={activeReceipt}'));
});


test('customer Cashfree return verifies payment server-side before refreshing authoritative records', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/context/AppContext.tsx', import.meta.url), 'utf8');

  assert.ok(source.includes("new URLSearchParams(window.location.search).get('cashfree_order_id')"));
  assert.ok(source.includes("fetch(`/api/cashfree/verify/${encodeURIComponent(orderId)}`"));
  assert.ok(source.includes("method: 'POST', credentials: 'same-origin', cache: 'no-store'"));
  assert.ok(source.includes('getCashfreeReturnAction(response.ok, payload, attempt)'));
  assert.ok(source.includes("action === 'paid'"));
  assert.ok(source.includes("action === 'stop'"));
  assert.ok(source.includes('CASHFREE_RETURN_MAX_ATTEMPTS'));
  assert.ok(source.includes('CASHFREE_RETURN_RETRY_DELAY_MS'));
  assert.ok(source.includes('resolveRetry = resolve;'), 'the retry delay exposes a cleanup resolver');
  assert.ok(source.includes('resolveRetry?.();'), 'effect cleanup releases a pending retry delay');
  assert.ok(source.includes("url.searchParams.delete('cashfree_order_id')"));
  assert.ok(source.includes("window.history.replaceState({}, '', url.toString())"));
  assert.ok(source.includes('window.location.reload()'));
});


test('Cashfree SDK resolved errors are surfaced without treating payment as confirmed', async () => {
  const { hasCashfreeCheckoutError } = await import('../src/utils/paymentDisplay.ts');
  assert.equal(hasCashfreeCheckoutError({ error: { message: 'Checkout closed' } }), true);
  assert.equal(hasCashfreeCheckoutError({ error: 'SDK error' }), true);
  assert.equal(hasCashfreeCheckoutError({ redirect: true }), false);
  assert.equal(hasCashfreeCheckoutError({ paymentDetails: { paymentMessage: 'Attempt completed' } }), false);
  assert.equal(hasCashfreeCheckoutError(null), false);

  const { readFile } = await import('node:fs/promises');
  const paymentSource = await readFile(new URL('../src/components/payment/PaymentModal.tsx', import.meta.url), 'utf8');
  assert.ok(paymentSource.includes('hasCashfreeCheckoutError(checkoutResult)'));
  assert.ok(paymentSource.includes('KlickKar has not confirmed this payment.'));
});

test('corporate bank destination is shown only for bank-settled receipt payment modes', async () => {
  const { shouldShowCorporateBankDestination } = await import('../src/utils/paymentDisplay.ts');
  for (const mode of ['NEFT', 'RTGS', 'IMPS', 'Bank Transfer', 'Demand Draft (DD)', 'Bank Transfer (NEFT/RTGS)'] as const) {
    assert.equal(shouldShowCorporateBankDestination(mode), true, mode);
  }
  assert.equal(shouldShowCorporateBankDestination('Cash on Site'), false);
  assert.equal(shouldShowCorporateBankDestination('UPI'), false);
  assert.equal(shouldShowCorporateBankDestination('Pay Now (Online)'), false);
});


test('payment and receipt views do not invent customer contact details when fields are missing', async () => {
  const { readFile } = await import('node:fs/promises');
  const paymentSource = await readFile(new URL('../src/components/payment/PaymentModal.tsx', import.meta.url), 'utf8');
  const receiptSource = await readFile(new URL('../src/components/payment/ReceiptModal.tsx', import.meta.url), 'utf8');

  assert.ok(paymentSource.includes("quotation?.customerPhone || currentUser?.phone || '';"));
  assert.ok(paymentSource.includes("quotation?.customerEmail || currentUser?.email || '';"));
  assert.ok(paymentSource.includes("{customerPhone || 'Not provided'}"));
  assert.ok(paymentSource.includes("{customerEmail || 'Not provided'}"));
  assert.ok(!paymentSource.includes('+91 96546 10640'));
  assert.ok(!paymentSource.includes('customer@klickkar.com'));
  assert.ok(receiptSource.includes("{receipt.customerPhone || 'Not provided'}"));
  assert.ok(receiptSource.includes("{receipt.customerEmail || 'Not provided'}"));
});


test('payment and receipt views do not invent a customer name when it is missing', async () => {
  const { readFile } = await import('node:fs/promises');
  const paymentSource = await readFile(new URL('../src/components/payment/PaymentModal.tsx', import.meta.url), 'utf8');
  const receiptSource = await readFile(new URL('../src/components/payment/ReceiptModal.tsx', import.meta.url), 'utf8');

  assert.ok(paymentSource.includes("quotation?.customerName || currentUser?.name || '';"));
  assert.ok(paymentSource.includes("{customerName || 'Not provided'}"));
  assert.ok(paymentSource.includes("{customerName || 'Name not provided'}"));
  assert.ok(!paymentSource.includes("'Valued Customer'"));
  assert.ok(receiptSource.includes("{receipt.customerName || 'Not provided'}"));
});


test('Cash on Site payment UI displays and pre-checks the configured collection limit', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/components/payment/PaymentModal.tsx', import.meta.url), 'utf8');

  assert.ok(source.includes('cashOnSiteMaxLimit ?? 20000'));
  assert.ok(source.includes('Math.round(effectiveAmount * 100) > Math.round(cashLimit * 100)'));
  assert.ok(source.includes('Cash on Site collection is limited to'));
});


test('payment modal preserves an explicitly configured zero-percent advance rate', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/components/payment/PaymentModal.tsx', import.meta.url), 'utf8');

  assert.ok(source.includes('settings.paymentTerms?.standardAdvancePercentage ?? 40'));
  assert.equal(source.includes('standardAdvancePercentage || 40'), false);
});


test('each newly opened payment modal receives a fresh idempotency key for its payment session', async () => {
  const { readFile } = await import('node:fs/promises');
  const contextSource = await readFile(new URL('../src/context/AppContext.tsx', import.meta.url), 'utf8');
  const paymentSource = await readFile(new URL('../src/components/payment/PaymentModal.tsx', import.meta.url), 'utf8');

  assert.ok(contextSource.includes('idempotencyKey: string;'));
  assert.ok(contextSource.includes('setActivePaymentModal({ isOpen: true, idempotencyKey: crypto.randomUUID(), ...opts });'));
  assert.ok(paymentSource.includes('const idempotencyKey = activePaymentModal.idempotencyKey;'));
  assert.ok(!paymentSource.includes('useState(() => crypto.randomUUID())'));
  assert.ok(paymentSource.includes('idempotencyKey,'));
});


test('Cashfree return retries only explicit Pending responses and stops at the bounded retry limit', () => {
  assert.equal(CASHFREE_RETURN_MAX_ATTEMPTS, 5);
  assert.equal(CASHFREE_RETURN_RETRY_DELAY_MS, 2_000);
  assert.equal(getCashfreeReturnAction(true, { status: 'Paid' }, 0), 'paid');
  assert.equal(getCashfreeReturnAction(true, { status: 'Paid' }, 99), 'paid');
  for (let attempt = 0; attempt < CASHFREE_RETURN_MAX_ATTEMPTS - 1; attempt += 1) {
    assert.equal(getCashfreeReturnAction(true, { status: 'Pending' }, attempt), 'retry', `pending attempt ${attempt + 1}`);
  }
  assert.equal(getCashfreeReturnAction(true, { status: 'Pending' }, CASHFREE_RETURN_MAX_ATTEMPTS - 1), 'stop');
  assert.equal(getCashfreeReturnAction(true, { status: 'Unverified' }, 0), 'stop');
  assert.equal(getCashfreeReturnAction(true, { status: 'Failed' }, 0), 'stop');
  assert.equal(getCashfreeReturnAction(true, { status: 'pending' }, 0), 'stop');
  assert.equal(getCashfreeReturnAction(false, { status: 'Paid' }, 0), 'stop', 'an HTTP error cannot confirm payment');
  assert.equal(getCashfreeReturnAction(true, null, 0), 'stop');
  assert.equal(getCashfreeReturnAction(true, undefined, 0), 'stop');
  assert.equal(getCashfreeReturnAction(true, [], 0), 'stop');
  assert.equal(getCashfreeReturnAction(true, 'Paid', 0), 'stop');
  assert.equal(getCashfreeReturnAction(true, { status: 'Pending' }, -1), 'stop');
  assert.equal(getCashfreeReturnAction(true, { status: 'Pending' }, Number.NaN), 'stop');
});
