import assert from 'node:assert/strict';
import test from 'node:test';

import { calculateInvoiceRevenueTotals } from '../src/utils/invoiceRevenue.ts';

test('invoice revenue counts successful partial payments and only the remaining balance as receivable', () => {
  assert.deepEqual(calculateInvoiceRevenueTotals([
    { grandTotal: 10_000, paidAmount: 2_500, paymentStatus: 'Partially Paid' },
    { grandTotal: 5_000, paymentStatus: 'Paid' },
    { grandTotal: 3_000, paymentStatus: 'Unpaid' },
  ]), {
    paidRevenue: 7_500,
    outstandingReceivables: 10_500,
  });
});

test('paid invoices remain fully collected for legacy records without paidAmount', () => {
  assert.deepEqual(calculateInvoiceRevenueTotals([
    { grandTotal: 1_234.56, paymentStatus: 'Paid' },
  ]), {
    paidRevenue: 1_234.56,
    outstandingReceivables: 0,
  });
});

test('failed and pending invoices remain receivables, while refunded and cancelled invoices are excluded', () => {
  assert.deepEqual(calculateInvoiceRevenueTotals([
    { grandTotal: 100, paidAmount: 100, paymentStatus: 'Pending' },
    { grandTotal: 200, paidAmount: 200, paymentStatus: 'Failed' },
    { grandTotal: 300, paidAmount: 300, paymentStatus: 'Refunded' },
    { grandTotal: 400, paidAmount: 0, paymentStatus: 'Cancelled' },
  ]), {
    paidRevenue: 0,
    outstandingReceivables: 300,
  });
});

test('partial paid amounts are bounded and totals are rounded to paise', () => {
  assert.deepEqual(calculateInvoiceRevenueTotals([
    { grandTotal: 100, paidAmount: 150, paymentStatus: 'Partially Paid' },
    { grandTotal: 80, paidAmount: -5, paymentStatus: 'Partially Paid' },
    { grandTotal: 50, paidAmount: 12.345, paymentStatus: 'Partially Paid' },
    { grandTotal: Number.NaN, paymentStatus: 'Paid' },
  ]), {
    paidRevenue: 112.35,
    outstandingReceivables: 117.65,
  });
});
