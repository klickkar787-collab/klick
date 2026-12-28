import assert from 'node:assert/strict';
import test from 'node:test';
import { getInvoiceGstDisplayType } from '../src/utils/gstHelper.ts';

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


test('invoice modal uses the same validated GST classification as the PDF', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/components/invoicing/GSTInvoiceModal.tsx', import.meta.url), 'utf8');

  assert.ok(source.includes('getInvoiceGstDisplayType(selectedInvoice.placeOfSupply)'));
  assert.ok(source.includes("gstDisplayType === 'IGST'"));
  assert.ok(source.includes('tax type not specified'));
  assert.ok(!source.includes("selectedInvoice.placeOfSupply?.startsWith('09')"));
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
  assert.ok(source.includes("payload.status !== 'Paid'"));
  assert.ok(source.includes("url.searchParams.delete('cashfree_order_id')"));
  assert.ok(source.includes("window.history.replaceState({}, '', url.toString())"));
  assert.ok(source.includes('window.location.reload()'));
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
