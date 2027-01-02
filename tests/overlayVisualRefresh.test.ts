import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('booking and payment overlays preserve their existing submit and checkout wiring', () => {
  const booking = read('../src/components/public/BookingModal.tsx');
  const payment = read('../src/components/payment/PaymentModal.tsx');

  assert.ok(booking.includes('onSubmit={handleSubmit}'));
  assert.ok(booking.includes('kk-booking-dialog'));
  assert.ok(booking.includes('getPublicBookableServices'));
  assert.ok(booking.includes('resolveBookableServiceId'));

  assert.ok(payment.includes('onSubmit={handlePaySubmit}'));
  assert.ok(payment.includes('kk-payment-dialog'));
  assert.ok(payment.includes('loadCashfreeSdk'));
  assert.ok(payment.includes('paymentSessionId'));
});

test('receipt, invoice and quotation retain their document output surfaces', () => {
  const receipt = read('../src/components/payment/ReceiptModal.tsx');
  const invoice = read('../src/components/invoicing/GSTInvoiceModal.tsx');
  const quotation = read('../src/components/invoicing/QuotationModal.tsx');

  assert.ok(receipt.includes('payment-receipt-print-area'));
  assert.ok(receipt.includes('kk-receipt-dialog'));
  assert.ok(invoice.includes('print-only-container'));
  assert.ok(invoice.includes('kk-invoice-dialog'));
  assert.ok(quotation.includes('exportQuotationPDF(selectedQuotation)'));
  assert.ok(quotation.includes('kk-quotation-dialog'));
});

test('support widgets retain their message handlers and fit narrow viewports', () => {
  const whatsapp = read('../src/components/common/WhatsAppWidget.tsx');
  const chatbot = read('../src/components/common/AIChatbotWidget.tsx');
  const styles = read('../src/index.css');

  assert.ok(whatsapp.includes('setMessageText('));
  assert.ok(whatsapp.includes('setIsOpen('));
  assert.ok(whatsapp.includes('kk-whatsapp-panel'));
  assert.ok(chatbot.includes('MAX_CHAT_MESSAGE_LENGTH'));
  assert.ok(chatbot.includes('setIsOpen('));
  assert.ok(chatbot.includes('kk-ai-panel'));

  assert.ok(styles.includes('width: min(24rem, calc(100vw - 2rem))'));
  assert.ok(styles.includes('height: min(32.5rem, calc(100dvh - 10rem))'));
  assert.ok(styles.includes(':focus-visible'));
  assert.ok(styles.includes('@media (max-width: 640px)'));
  assert.ok(styles.includes('@media (prefers-reduced-motion: reduce)'));
});
