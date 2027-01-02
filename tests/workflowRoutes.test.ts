import assert from 'node:assert/strict';
import test from 'node:test';
import { assertWorkflowSnapshotScope } from '../scripts/staging-authenticated-readonly-assertions.mjs';
import { canManuallySetInvoiceStatus } from '../src/utils/invoicePaymentStatus.ts';

test('invoices with successful payments cannot be reset or cancelled manually', () => {
  for (const currentStatus of ['Paid', 'Partially Paid'] as const) {
    assert.equal(canManuallySetInvoiceStatus(currentStatus, 1, 'Unpaid'), false);
    assert.equal(canManuallySetInvoiceStatus(currentStatus, 1, 'Cancelled'), false);
  }
  assert.equal(canManuallySetInvoiceStatus('Unpaid', 0, 'Unpaid'), true);
  assert.equal(canManuallySetInvoiceStatus('Unpaid', 0, 'Cancelled'), true);
  assert.equal(canManuallySetInvoiceStatus('Unpaid', 0.01, 'Unpaid'), false);
  assert.equal(canManuallySetInvoiceStatus('Unpaid', 0.01, 'Cancelled'), false);
  assert.equal(canManuallySetInvoiceStatus('Unpaid', Number.NaN, 'Cancelled'), false);
  assert.equal(canManuallySetInvoiceStatus('Unpaid', 0, 'Paid'), false);
  assert.equal(canManuallySetInvoiceStatus('Unpaid', 0, 'Partially Paid'), false);
});

test('GST invoice UI prevents manual Paid statuses that must come from recorded payments', async () => {
  const { readFile } = await import('node:fs/promises');
  const modal = await readFile(new URL('../src/components/invoicing/GSTInvoiceModal.tsx', import.meta.url), 'utf8');
  assert.ok(modal.includes('<option value="Partially Paid" disabled>Partially Paid (from recorded payments)</option>'));
  assert.ok(modal.includes('<option value="Paid" disabled>Paid (from recorded payments)</option>'));
  assert.ok(modal.includes('Paid and partially paid statuses are calculated from recorded successful payments.'));
});

import express from 'express';
import type { Pool } from 'pg';
import { createWorkflowRouter, resolveBookingProgress, resolveCashOnSitePolicy, exceedsCashOnSiteJobLimit, parseLeadConversionInput, parsePaymentInput, parseQuoteInput, parseBookingStatusInput, parseBookingSiteVisitProposalInput, parseBookingSiteVisitReviewInput, isSamePaymentRequest, isValidInvoiceGstBreakdown, hasValidInvoiceAggregateTotals, hasMatchingGstStateOfSupply, hasMatchingGstTypeForPlaceOfSupply, hasValidQuotationInvoiceItems, hasValidQuotationInvoiceTotals, hasValidQuotationApprovalTotal, hasPendingCashfreeCheckout, lockPaymentIdempotencyKey, canProviderSetBookingStatus, canProviderTransitionBookingStatus, lockActiveProviderForAssignment, canRejectQuotation, canApproveQuotationForBooking, canAssignProviderToBooking, lockBookingForPaymentReconciliation, bookingStatusAfterQuotationSent, bookingStatusAfterQuotationApproved } from '../src/server/workflowRoutes.ts';
import { SESSION_COOKIE_NAME } from '../src/server/authRoutes.ts';
import { OFFICIAL_COMPANY_DETAILS } from '../src/data/companyDetails.ts';
import { isValidGstPlaceOfSupply } from '../src/utils/gstStateCodes.ts';
import { MAX_PROVIDER_QUOTATION_AMOUNT } from '../src/utils/quotationLimits.ts';
import { exceedsOutstandingBalance, getFullPaymentInputMinimum, isFullyPaid, toPaise } from '../src/utils/money.ts';


test('GST place of supply must match a configured state code and exact state name', () => {
  assert.equal(isValidGstPlaceOfSupply('09-Uttar Pradesh'), true);
  assert.equal(isValidGstPlaceOfSupply('07-Delhi'), true);
  assert.equal(isValidGstPlaceOfSupply('99-Unknown State'), false);
  assert.equal(isValidGstPlaceOfSupply('25-Daman and Diu'), false);
  assert.equal(isValidGstPlaceOfSupply('07-Uttar Pradesh'), false);
  assert.equal(isValidGstPlaceOfSupply('09-uttar pradesh'), false);
  assert.equal(isValidGstPlaceOfSupply('09'), false);
});

test('invoice conversion rejects malformed, non-finite and mismatched approved quotation line items', () => {
  const valid = [{ description: 'Fabrication work', unit: 'job', quantity: 2, unitPrice: 500 }];
  assert.equal(hasValidQuotationInvoiceItems(valid, 1000), true);
  assert.equal(hasValidQuotationInvoiceItems(valid, '1000.00'), true,
    'PostgreSQL NUMERIC subtotal values may be returned as decimal strings');
  assert.equal(hasValidQuotationInvoiceItems(valid, ''), false);
  assert.equal(hasValidQuotationInvoiceItems([], 0), false);
  assert.equal(hasValidQuotationInvoiceItems([{ ...valid[0], quantity: Number.NaN }], 1000), false);
  assert.equal(hasValidQuotationInvoiceItems([{ ...valid[0], unitPrice: Number.POSITIVE_INFINITY }], 1000), false);
  assert.equal(hasValidQuotationInvoiceItems([{ ...valid[0], quantity: 2, unitPrice: 100_000_000 }], 1000), false);
  assert.equal(hasValidQuotationInvoiceItems(valid, 999), false, 'stored subtotal must reconcile with the line items');
  assert.equal(hasValidQuotationInvoiceItems(valid, Number.NaN), false);
});

test('quotation approval totals accept database numeric strings but enforce the GST-inclusive cap', () => {
  assert.equal(hasValidQuotationApprovalTotal(100), true);
  assert.equal(hasValidQuotationApprovalTotal('100.00'), true,
    'PostgreSQL NUMERIC values may be returned as decimal strings');
  assert.equal(hasValidQuotationApprovalTotal(String(MAX_PROVIDER_QUOTATION_AMOUNT)), true,
    'an approved quotation may equal the configured amount cap');
  assert.equal(hasValidQuotationApprovalTotal(String(MAX_PROVIDER_QUOTATION_AMOUNT + 1)), false,
    'legacy quotations above the cap cannot be approved');
  assert.equal(hasValidQuotationApprovalTotal(''), false);
  assert.equal(hasValidQuotationApprovalTotal('Infinity'), false);
  assert.equal(hasValidQuotationApprovalTotal(Number.NaN), false);
});

test('invoice conversion rejects non-finite or inconsistent approved totals and tax', () => {
  assert.equal(hasValidQuotationInvoiceTotals(1180, 180, 1180, 1000, 0), true);
  assert.equal(hasValidQuotationInvoiceTotals('1180.00', '180.00', 1180, 1000, 0), true,
    'PostgreSQL NUMERIC totals and tax may be returned as decimal strings');
  assert.equal(hasValidQuotationInvoiceTotals(' ', 180, 1180, 1000, 0), false);
  assert.equal(hasValidQuotationInvoiceTotals(Number.NaN, 180, 1180, 1000, 0), false);
  assert.equal(hasValidQuotationInvoiceTotals(1180, Number.POSITIVE_INFINITY, 1180, 1000, 0), false);
  assert.equal(hasValidQuotationInvoiceTotals(1180, 170, 1180, 1000, 0), false);
  assert.equal(hasValidQuotationInvoiceTotals(1180, 180, Number.NaN, 1000, 0), false);
  assert.equal(hasValidQuotationInvoiceTotals(
    MAX_PROVIDER_QUOTATION_AMOUNT + 1, 21_875_000, MAX_PROVIDER_QUOTATION_AMOUNT + 1, 78_125_000, 0,
  ), false, 'approved grand totals cannot exceed the invoice amount cap');
  assert.equal(hasValidQuotationInvoiceTotals(
    MAX_PROVIDER_QUOTATION_AMOUNT, 21_875_000, MAX_PROVIDER_QUOTATION_AMOUNT, 78_125_000, 0,
  ), true, 'grand totals exactly at the configured cap remain valid');
});

test('invoice GST type must match the approved place-of-supply state', () => {
  assert.equal(hasMatchingGstTypeForPlaceOfSupply('CGST_SGST', '09-Uttar Pradesh'), true);
  assert.equal(hasMatchingGstTypeForPlaceOfSupply('IGST', '07-Delhi'), true);
  assert.equal(hasMatchingGstTypeForPlaceOfSupply('IGST', '09-Uttar Pradesh'), false);
  assert.equal(hasMatchingGstTypeForPlaceOfSupply('CGST_SGST', '07-Delhi'), false);
  assert.equal(hasMatchingGstTypeForPlaceOfSupply('CGST_SGST', 'invalid'), false);
  assert.equal(hasMatchingGstTypeForPlaceOfSupply(null, '09-Uttar Pradesh'), false);
});

test('invoice place of supply must preserve the approved quotation GST state', () => {
  assert.equal(hasMatchingGstStateOfSupply('09-Uttar Pradesh', '09-Uttar Pradesh'), true);
  assert.equal(hasMatchingGstStateOfSupply('09-Uttar Pradesh', '09-Uttar Pradesh '), false);
  assert.equal(hasMatchingGstStateOfSupply('09-Uttar Pradesh', '07-Delhi'), false);
  assert.equal(hasMatchingGstStateOfSupply('invalid', '09-Uttar Pradesh'), false);
  assert.equal(hasMatchingGstStateOfSupply('09-Uttar Pradesh', null), false);
});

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

test('quotation parser rejects oversized line totals and aggregate subtotals', () => {
  const base = {
    bookingId: '123e4567-e89b-42d3-a456-426614174000',
    validUntil: '2099-01-01',
    serviceCategory: 'Fabrication',
    placeOfSupply: '07-Delhi',
    discount: 0,
    gstRate: 18,
    terms: [],
  };
  const item = { description: 'Confirmed work', hsnSac: '0000', quantity: 1, unit: 'job', unitPrice: 1, type: 'labour' };
  assert.equal(parseQuoteInput({ ...base, items: [{ ...item, quantity: 2, unitPrice: MAX_PROVIDER_QUOTATION_AMOUNT }] }), null,
    'a single rounded line total above the amount limit is rejected');
  assert.equal(parseQuoteInput({ ...base, items: [{ ...item, unitPrice: 0 }] }), null,
    'zero-priced line items are rejected');
  assert.equal(parseQuoteInput({ ...base, items: [
    { ...item, unitPrice: MAX_PROVIDER_QUOTATION_AMOUNT / 2 + 1 },
    { ...item, unitPrice: MAX_PROVIDER_QUOTATION_AMOUNT / 2 + 1 },
  ] }), null, 'the aggregate subtotal cannot exceed the amount limit');
  const atLimit = parseQuoteInput({ ...base, items: [{ ...item, unitPrice: MAX_PROVIDER_QUOTATION_AMOUNT }], gstRate: 0 });
  assert.equal(atLimit?.subtotal, MAX_PROVIDER_QUOTATION_AMOUNT);
  assert.equal(atLimit?.grandTotal, MAX_PROVIDER_QUOTATION_AMOUNT);

  const reachesGrandTotalCap = parseQuoteInput({
    ...base, items: [{ ...item, unitPrice: 78_125_000 }], gstRate: 28,
  });
  assert.equal(reachesGrandTotalCap?.grandTotal, MAX_PROVIDER_QUOTATION_AMOUNT,
    'the final amount including 28% GST may equal the configured cap');

  const exceedsGrandTotalCap = parseQuoteInput({
    ...base, items: [{ ...item, unitPrice: MAX_PROVIDER_QUOTATION_AMOUNT }], gstRate: 28,
  });
  assert.equal(exceedsGrandTotalCap, null,
    'a quotation whose GST pushes the grand total above the cap is rejected before persistence');
});

test('quotation parser uses the explicitly confirmed GST rate, including zero-rated supplies', () => {
  const base = {
    bookingId: '123e4567-e89b-42d3-a456-426614174000',
    validUntil: '2099-01-01',
    serviceCategory: 'Fabrication',
    placeOfSupply: '07-Delhi',
    items: [{ description: 'Confirmed service', hsnSac: '0000', quantity: 1, unit: 'job', unitPrice: 100, type: 'labour' }],
    discount: 0,
    terms: [],
  };

  const zeroRated = parseQuoteInput({ ...base, gstRate: 0 });
  assert.equal(zeroRated?.gstRate, 0);
  assert.equal(zeroRated?.igstAmount, 0);
  assert.equal(zeroRated?.grandTotal, 100);

  const reducedRate = parseQuoteInput({ ...base, gstRate: 5 });
  assert.equal(reducedRate?.gstRate, 5);
  assert.equal(reducedRate?.igstAmount, 5);
  assert.equal(reducedRate?.grandTotal, 105);
});

test('quotation GST totals use the same per-line rounding as invoice generation', () => {
  const quote = parseQuoteInput({
    bookingId: '123e4567-e89b-42d3-a456-426614174000',
    validUntil: '2099-01-01',
    serviceCategory: 'Fabrication',
    placeOfSupply: '07-Delhi',
    items: Array.from({ length: 10 }, (_, index) => ({
      description: `Small item ${index + 1}`, hsnSac: '0000', quantity: 1,
      unit: 'unit', unitPrice: 0.04, type: 'material',
    })),
    discount: 0,
    gstRate: 18,
    terms: [],
  });

  assert.equal(quote?.subtotal, 0.4);
  assert.equal(quote?.igstAmount, 0.1);
  assert.equal(quote?.grandTotal, 0.5);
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
  assert.equal(parseQuoteInput({ ...base, placeOfSupply: '99-Unknown State' }), null);
});

test('completed bookings always resolve to 100 percent progress', () => {
  assert.equal(resolveBookingProgress('Completed'), 100);
  assert.equal(resolveBookingProgress('Completed', 35), 100);
  assert.equal(resolveBookingProgress('In Progress', 35), 35);
  assert.equal(resolveBookingProgress('Scheduled'), undefined);
});

test('booking status parser rejects oversized notes instead of silently truncating them', () => {
  assert.equal(parseBookingStatusInput({ status: 'In Progress', notes: 'x'.repeat(2001) }), null);
  assert.equal(parseBookingStatusInput({ status: 'In Progress', notes: 42 }), null);
  assert.equal(parseBookingStatusInput({ status: 'Unknown' }), null);
  assert.equal(parseBookingStatusInput([]), null);
  assert.deepEqual(parseBookingStatusInput({ status: 'Requested', notes: '  Customer update  ', progress: 45.126 }), {
    status: 'Pending',
    notes: 'Customer update',
    progress: 45.13,
  });
  assert.equal(parseBookingStatusInput({ status: 'In Progress', notes: 'x'.repeat(2000) })?.notes?.length, 2000);
  assert.equal(parseBookingStatusInput({ status: 'In Progress', progress: 101 }), null);
});

test('Partner site visit proposal parser accepts only future India dates and approved time windows', () => {
  assert.deepEqual(parseBookingSiteVisitProposalInput({
    visitDate: '2099-04-19',
    timeSlot: '09:00-12:00',
    notes: '  Please arrange gate access.  ',
  }), {
    visitDate: '2099-04-19',
    timeSlot: '09:00-12:00',
    notes: 'Please arrange gate access.',
  });
  assert.equal(parseBookingSiteVisitProposalInput({ visitDate: '2020-01-01', timeSlot: '09:00-12:00' }), null);
  assert.equal(parseBookingSiteVisitProposalInput({ visitDate: '2099-02-30', timeSlot: '09:00-12:00' }), null);
  assert.equal(parseBookingSiteVisitProposalInput({ visitDate: '2099-04-19', timeSlot: '08:00-09:00' }), null);
  assert.equal(parseBookingSiteVisitProposalInput({ visitDate: '2099-04-19', timeSlot: '09:00-12:00', notes: 'x'.repeat(801) }), null);
  assert.equal(parseBookingSiteVisitProposalInput([]), null);
});

test('Admin site visit review parser accepts only confirm or decline decisions', () => {
  assert.deepEqual(parseBookingSiteVisitReviewInput({ decision: 'confirmed', notes: 'Confirmed with customer.' }), {
    decision: 'confirmed',
    notes: 'Confirmed with customer.',
  });
  assert.deepEqual(parseBookingSiteVisitReviewInput({ decision: 'declined' }), { decision: 'declined', notes: '' });
  assert.equal(parseBookingSiteVisitReviewInput({ decision: 'pending' }), null);
  assert.equal(parseBookingSiteVisitReviewInput({ decision: 'confirmed', notes: 'x'.repeat(501) }), null);
  assert.equal(parseBookingSiteVisitReviewInput([]), null);
});

test('custom invoice aggregate totals stay bounded and reconcile', () => {
  assert.equal(hasValidInvoiceAggregateTotals(1000, 180, 1180), true);
  assert.equal(hasValidInvoiceAggregateTotals(MAX_PROVIDER_QUOTATION_AMOUNT + 0.01, 0, MAX_PROVIDER_QUOTATION_AMOUNT + 0.01), false);
  assert.equal(hasValidInvoiceAggregateTotals(1000, MAX_PROVIDER_QUOTATION_AMOUNT + 1, MAX_PROVIDER_QUOTATION_AMOUNT + 1000), false);
  assert.equal(hasValidInvoiceAggregateTotals(1000, 180, 1179.97), false);
  assert.equal(hasValidInvoiceAggregateTotals(Number.POSITIVE_INFINITY, 0, 1), false);
  assert.equal(hasValidInvoiceAggregateTotals(0, 0, 0), false);
});

test('custom invoice GST breakdown validates component rates and calculated amounts', () => {
  const intraState = {
    taxableValue: 100, gstRate: 18,
    cgstRate: 9, cgstAmount: 9,
    sgstRate: 9, sgstAmount: 9,
    igstRate: 0, igstAmount: 0,
  };
  assert.equal(isValidInvoiceGstBreakdown(intraState, '09'), true);
  assert.equal(isValidInvoiceGstBreakdown(intraState, '99'), false, 'unknown GST state codes are rejected');

  const interState = {
    taxableValue: 100, gstRate: 18,
    cgstRate: 0, cgstAmount: 0,
    sgstRate: 0, sgstAmount: 0,
    igstRate: 18, igstAmount: 18,
  };
  assert.equal(isValidInvoiceGstBreakdown(interState, '27'), true);
  assert.equal(isValidInvoiceGstBreakdown(intraState, '27'), false);
  assert.equal(isValidInvoiceGstBreakdown(interState, '09'), false);
  assert.equal(isValidInvoiceGstBreakdown(intraState, 'invalid'), false);
  assert.equal(isValidInvoiceGstBreakdown({ ...intraState, cgstRate: 12 }, '09'), false);
  assert.equal(isValidInvoiceGstBreakdown({ ...intraState, sgstAmount: 8 }, '09'), false);
  assert.equal(isValidInvoiceGstBreakdown({ ...intraState, igstRate: 18 }, '09'), false);
  assert.equal(isValidInvoiceGstBreakdown({ ...interState, igstRate: 5 }, '27'), false);
  assert.equal(isValidInvoiceGstBreakdown({ ...interState, cgstAmount: 1 }, '27'), false);
  assert.equal(isValidInvoiceGstBreakdown({ ...intraState, gstRate: 28 }, '09'), false);
});

test('payment idempotency replay must match invoice, amount, payment mode and transaction reference', () => {
  const existing = {
    invoice_id: '123e4567-e89b-42d3-a456-426614174000',
    amount: '500.00',
    payment_mode: 'UPI',
    transaction_reference: 'UTR-12345',
  };
  const input = {
    invoiceId: '123e4567-e89b-42d3-a456-426614174000',
    amount: 500,
    paymentMode: 'UPI',
    transactionReference: 'UTR-12345',
  };
  assert.equal(isSamePaymentRequest(existing, input), true);
  assert.equal(isSamePaymentRequest(existing, { ...input, transactionReference: 'utr-12345' }), true);
  assert.equal(isSamePaymentRequest(existing, { ...input, amount: 501 }), false);
  assert.equal(isSamePaymentRequest(existing, { ...input, paymentMode: 'NEFT' }), false);
  assert.equal(isSamePaymentRequest(existing, { ...input, transactionReference: 'UTR-OTHER' }), false);
  assert.equal(isSamePaymentRequest(existing, { ...input, invoiceId: '223e4567-e89b-42d3-a456-426614174000' }), false);
  assert.equal(isSamePaymentRequest({ ...existing, transaction_reference: null }, { ...input, transactionReference: '' }), true);
});

test('Cash on Site policy uses persisted admin settings and safe defaults', () => {
  assert.deepEqual(resolveCashOnSitePolicy(undefined), {
    enabled: OFFICIAL_COMPANY_DETAILS.paymentTerms.allowCashOnSite,
    maxAmount: OFFICIAL_COMPANY_DETAILS.paymentTerms.cashOnSiteMaxLimit,
  });
  const configured = {
    ...OFFICIAL_COMPANY_DETAILS,
    paymentTerms: { ...OFFICIAL_COMPANY_DETAILS.paymentTerms, allowCashOnSite: false, cashOnSiteMaxLimit: 7500 },
  };
  assert.deepEqual(resolveCashOnSitePolicy(configured), { enabled: false, maxAmount: 7500 });
  assert.equal(resolveCashOnSitePolicy({ paymentTerms: { allowCashOnSite: true, cashOnSiteMaxLimit: 1 } }), null);
});

test('Cash on Site job limit includes earlier collections and compares exact paise', () => {
  assert.equal(exceedsCashOnSiteJobLimit(500, 19500, 20000), false);
  assert.equal(exceedsCashOnSiteJobLimit(500.01, 19500, 20000), true);
  assert.equal(exceedsCashOnSiteJobLimit(100, 20000, 20000), true);
  assert.equal(exceedsCashOnSiteJobLimit(1, 0, 0), true);
  assert.equal(exceedsCashOnSiteJobLimit(Number.NaN, 0, 20000), true);
});


test('invoice reconciliation compares exact paise and never forgives a one-paise shortfall or overpayment', () => {
  assert.equal(toPaise('100.00'), 10000);
  assert.equal(toPaise(99.99), 9999);
  assert.equal(exceedsOutstandingBalance(0.01, 100, 99.99), false, 'the exact outstanding paisa is accepted');
  assert.equal(exceedsOutstandingBalance(0.02, 100, 99.99), true, 'one paisa above the outstanding balance is rejected');
  assert.equal(exceedsOutstandingBalance(100.01, 100, 0), true, 'a one-paisa invoice overpayment is rejected');
  assert.equal(exceedsOutstandingBalance(1, 100, 100.01), true, 'an already-overpaid invoice cannot accept another payment');
  assert.equal(exceedsOutstandingBalance(Number.NaN, 100, 0), true, 'invalid amounts fail closed');
  assert.equal(isFullyPaid(99.99, 100), false, 'one paisa outstanding is not Paid');
  assert.equal(isFullyPaid(100, 100), true);
  assert.equal(isFullyPaid(100.01, 100), true);
  assert.equal(isFullyPaid(1, 0), false, 'a zero-value invoice is not treated as settled');
});

test('full payment input allows a sub-₹500 exact remaining invoice balance', () => {
  assert.equal(getFullPaymentInputMinimum(499), 499);
  assert.equal(getFullPaymentInputMinimum(0.01), 0.01);
  assert.equal(getFullPaymentInputMinimum(500), 500);
  assert.equal(getFullPaymentInputMinimum(1200), 500);
  assert.equal(getFullPaymentInputMinimum(0), 0);
  assert.equal(getFullPaymentInputMinimum(-1), 0);
  assert.equal(getFullPaymentInputMinimum(Number.NaN), 0);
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
  assert.equal(parsePaymentInput({ ...input, idempotencyKey: '123e4567-e89b-42d3-a456-426614174001-extra' }), null);
  assert.equal(parsePaymentInput({ ...input, invoiceId: '123e4567-e89b-42d3-a456-426614174000-extra' }), null);
  assert.equal(parsePaymentInput({ ...input, transactionReference: 'x'.repeat(121) }), null);
  assert.equal(parsePaymentInput({ ...input, idempotencyKey: 'bad-key' }), null);
  assert.equal(parsePaymentInput({ ...input, paymentMode: 'Pay Now (Online)' }), null);
});


test('customer workflow snapshot returns only rows scoped to the authenticated customer account', async () => {
  const customerId = '323e4567-e89b-42d3-a456-426614174002';
  const workflowQueries: Array<{ sql: string; params?: unknown[] }> = [];
  const customerRow = {
    id: customerId,
    email: 'customer@example.test',
    full_name: 'Test Customer',
    phone: '+919876543210',
    company_name: null,
    role: 'customer',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const pool = {
    query: async (sql: string, params?: unknown[]) => {
      if (sql.includes('FROM user_sessions s')) return { rows: [customerRow], rowCount: 1 };
      workflowQueries.push({ sql, params });
      return { rows: [], rowCount: 0 };
    },
  } as unknown as Pool;
  const app = express();
  app.use('/api/workflows', createWorkflowRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const response = await fetch(`${baseUrl}/api/workflows/snapshot`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session` },
    });
    assert.equal(response.status, 200);
    const payload = await response.json() as Record<string, unknown>;
    assert.deepEqual(payload, { bookings: [], quotations: [], invoices: [], payments: [], providers: [] });
    assert.equal(workflowQueries.length, 4);
    assert.ok(workflowQueries.every(({ params }) => params?.[0] === customerId));
    assert.ok(workflowQueries[0].sql.includes('WHERE b.customer_user_id=$1'));
    assert.doesNotMatch(workflowQueries[0].sql, /assigned_provider_name|service_providers/);
    assert.ok(workflowQueries[1].sql.includes('WHERE q.customer_user_id=$1'));
    assert.ok(workflowQueries[2].sql.includes('WHERE i.customer_user_id=$1'));
    assert.ok(workflowQueries[3].sql.includes('i.customer_user_id=$1'));
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('provider workflow snapshot returns only bookings and quotations assigned to the authenticated active provider', async () => {
  const providerUserId = '423e4567-e89b-42d3-a456-426614174003';
  const workflowQueries: Array<{ sql: string; params?: unknown[] }> = [];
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
    query: async (sql: string, params?: unknown[]) => {
      if (sql.includes('FROM user_sessions s')) return { rows: [providerRow], rowCount: 1 };
      workflowQueries.push({ sql, params });
      return { rows: [], rowCount: 0 };
    },
  } as unknown as Pool;
  const app = express();
  app.use('/api/workflows', createWorkflowRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/workflows/snapshot`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session` },
    });
    assert.equal(response.status, 200);
    const payload = await response.json() as Record<string, unknown>;
    assert.deepEqual(payload, { bookings: [], quotations: [], invoices: [], payments: [], providers: [] });
    assert.equal(workflowQueries.length, 3);
    assert.ok(workflowQueries.every(({ params }) => params?.[0] === providerUserId));
    assert.ok(workflowQueries[0].sql.includes('WHERE sp.user_id=$1 AND sp.status=\'active\''));
    assert.ok(workflowQueries[1].sql.includes('WHERE sp.user_id=$1 AND sp.status=\'active\''));
    assert.ok(workflowQueries[2].sql.includes('WHERE user_id=$1 AND status=\'active\''));
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('workflow snapshot rejects unauthenticated customer requests before querying customer records', async () => {
  let workflowQueries = 0;
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions s')) return { rows: [], rowCount: 0 };
      workflowQueries += 1;
      return { rows: [], rowCount: 0 };
    },
  } as unknown as Pool;
  const app = express();
  app.use('/api/workflows', createWorkflowRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/workflows/snapshot`);
    assert.equal(response.status, 401);
    assert.equal(workflowQueries, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('providers cannot infer another provider booking state through status transition errors', async () => {
  const providerUserId = '523e4567-e89b-42d3-a456-426614174004';
  const otherProviderUserId = '623e4567-e89b-42d3-a456-426614174005';
  const providerRow = {
    id: providerUserId,
    email: 'provider@example.test',
    full_name: 'Test Provider',
    phone: '+919876543210',
    company_name: null,
    role: 'provider',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const statements: string[] = [];
  const client = {
    query: async (sql: string) => {
      statements.push(sql);
      if (sql.includes('FROM bookings WHERE id=$1 FOR UPDATE')) {
        return { rows: [{ id: '723e4567-e89b-42d3-a456-426614174006', status: 'Completed', assigned_provider_id: '823e4567-e89b-42d3-a456-426614174007', metadata: {} }], rowCount: 1 };
      }
      if (sql.includes('SELECT user_id FROM service_providers')) return { rows: [{ user_id: otherProviderUserId }], rowCount: 1 };
      if (sql.includes('FROM user_accounts')) return { rows: [{ id: otherProviderUserId }], rowCount: 1 };
      if (sql.includes('SELECT id,display_name,user_id FROM service_providers')) {
        return { rows: [{ id: '823e4567-e89b-42d3-a456-426614174007', user_id: otherProviderUserId }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => sql.includes('FROM user_sessions s')
      ? { rows: [providerRow], rowCount: 1 }
      : { rows: [], rowCount: 0 },
    connect: async () => client,
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/workflows', createWorkflowRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');

  try {
    const origin = `http://127.0.0.1:${address.port}`;
    const response = await fetch(`${origin}/api/workflows/bookings/723e4567-e89b-42d3-a456-426614174006/status`, {
      method: 'PATCH',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
        Origin: origin,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'In Progress' }),
    });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: 'This booking is not assigned to your active provider account.' });
    assert.ok(statements.includes('ROLLBACK'));
    assert.equal(statements.some((sql) => sql.includes('UPDATE bookings SET status=')), false);
    assert.equal(statements.some((sql) => sql.includes('INSERT INTO audit_log')), false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('assigned providers cannot skip required booking stages', async () => {
  const providerUserId = '523e4567-e89b-42d3-a456-426614174004';
  const providerRow = {
    id: providerUserId,
    email: 'provider@example.test',
    full_name: 'Test Provider',
    phone: '+919876543210',
    company_name: null,
    role: 'provider',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const statements: string[] = [];
  const client = {
    query: async (sql: string) => {
      statements.push(sql);
      if (sql.includes('FROM bookings WHERE id=$1 FOR UPDATE')) {
        return { rows: [{ id: '723e4567-e89b-42d3-a456-426614174006', status: 'Scheduled', assigned_provider_id: '823e4567-e89b-42d3-a456-426614174007', metadata: {} }], rowCount: 1 };
      }
      if (sql.includes('SELECT user_id FROM service_providers')) return { rows: [{ user_id: providerUserId }], rowCount: 1 };
      if (sql.includes('FROM user_accounts')) return { rows: [{ id: providerUserId }], rowCount: 1 };
      if (sql.includes('SELECT id,display_name,user_id FROM service_providers')) {
        return { rows: [{ id: '823e4567-e89b-42d3-a456-426614174007', user_id: providerUserId }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => sql.includes('FROM user_sessions s')
      ? { rows: [providerRow], rowCount: 1 }
      : { rows: [], rowCount: 0 },
    connect: async () => client,
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/workflows', createWorkflowRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');

  try {
    const origin = `http://127.0.0.1:${address.port}`;
    const response = await fetch(`${origin}/api/workflows/bookings/723e4567-e89b-42d3-a456-426614174006/status`, {
      method: 'PATCH',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
        Origin: origin,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'Completed' }),
    });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: 'This booking cannot move from its current stage to the requested stage.' });
    assert.ok(statements.includes('ROLLBACK'));
    assert.equal(statements.some((sql) => sql.includes('UPDATE bookings SET status=')), false);
    assert.equal(statements.some((sql) => sql.includes('INSERT INTO audit_log')), false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('customers cannot update booking status through the workflow API', async () => {
  const customerId = '323e4567-e89b-42d3-a456-426614174002';
  const customerRow = {
    id: customerId,
    email: 'customer@example.test',
    full_name: 'Test Customer',
    phone: '+919876543210',
    company_name: null,
    role: 'customer',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  let mutationQueries = 0;
  let connectCalls = 0;
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions s')) return { rows: [customerRow], rowCount: 1 };
      mutationQueries += 1;
      return { rows: [], rowCount: 0 };
    },
    connect: async () => {
      connectCalls += 1;
      throw new Error('Customer status updates must be rejected before opening a transaction.');
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/workflows', createWorkflowRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');

  try {
    const url = `http://127.0.0.1:${address.port}/api/workflows/bookings/123e4567-e89b-42d3-a456-426614174000/status`;
    const response = await fetch(url, {
      method: 'PATCH',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
        Origin: `http://127.0.0.1:${address.port}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'Completed' }),
    });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: 'Only admins or assigned providers can update booking status.' });
    assert.equal(mutationQueries, 0);
    assert.equal(connectCalls, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('customers cannot record manual invoice payments through the workflow API', async () => {
  const customerRow = {
    id: '323e4567-e89b-42d3-a456-426614174002',
    email: 'customer@example.test',
    full_name: 'Test Customer',
    phone: '+919876543210',
    company_name: null,
    role: 'customer',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  let nonSessionQueries = 0;
  let connectCalls = 0;
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions s')) return { rows: [customerRow], rowCount: 1 };
      nonSessionQueries += 1;
      return { rows: [], rowCount: 0 };
    },
    connect: async () => {
      connectCalls += 1;
      throw new Error('Customer payment recording must be rejected before opening a transaction.');
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/workflows', createWorkflowRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');

  try {
    const origin = `http://127.0.0.1:${address.port}`;
    const response = await fetch(`${origin}/api/workflows/payments`, {
      method: 'POST',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
        Origin: origin,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        invoiceId: '123e4567-e89b-42d3-a456-426614174000',
        amount: 100,
        paymentMode: 'UPI',
        idempotencyKey: '123e4567-e89b-42d3-a456-426614174001',
      }),
    });
    assert.equal(response.status, 403);
    assert.equal(nonSessionQueries, 0);
    assert.equal(connectCalls, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('customers cannot create invoices from quotations or through custom invoice entry', async () => {
  const customerRow = {
    id: '323e4567-e89b-42d3-a456-426614174002',
    email: 'customer@example.test',
    full_name: 'Test Customer',
    phone: '+919876543210',
    company_name: null,
    role: 'customer',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  let nonSessionQueries = 0;
  let connectCalls = 0;
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions s')) return { rows: [customerRow], rowCount: 1 };
      nonSessionQueries += 1;
      return { rows: [], rowCount: 0 };
    },
    connect: async () => {
      connectCalls += 1;
      throw new Error('Customer invoice creation must be rejected before opening a transaction.');
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/workflows', createWorkflowRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');

  try {
    const origin = `http://127.0.0.1:${address.port}`;
    const headers = {
      Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      Origin: origin,
      'Content-Type': 'application/json',
    };
    const fromQuotation = await fetch(`${origin}/api/workflows/invoices/from-quotation/123e4567-e89b-42d3-a456-426614174000`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ placeOfSupply: '09-Uttar Pradesh' }),
    });
    const customInvoice = await fetch(`${origin}/api/workflows/invoices/custom`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        customerName: 'Test Customer',
        customerAddress: 'Noida',
        placeOfSupply: '09-Uttar Pradesh',
        items: [{ description: 'Service', quantity: 1, rate: 100 }],
      }),
    });
    assert.equal(fromQuotation.status, 403);
    assert.equal(customInvoice.status, 403);
    assert.equal(nonSessionQueries, 0);
    assert.equal(connectCalls, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('custom invoice creation rolls back invoice records when audit logging fails', async () => {
  const adminRow = {
    id: '523e4567-e89b-42d3-a456-426614174004',
    email: 'admin@example.test',
    full_name: 'Test Admin',
    phone: '+919876543212',
    company_name: null,
    role: 'admin',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const statements: string[] = [];
  const client = {
    query: async (sql: string) => {
      const normalized = sql.trim();
      statements.push(normalized);
      if (normalized.startsWith('INSERT INTO invoices')) {
        return { rows: [{ id: '923e4567-e89b-42d3-a456-426614174008' }], rowCount: 1 };
      }
      if (normalized.startsWith('UPDATE bookings SET payment_status')) return { rows: [], rowCount: 1 };
      if (normalized.startsWith('INSERT INTO audit_log')) {
        throw new Error('audit storage unavailable');
      }
      return { rows: [], rowCount: 1 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions s')) return { rows: [adminRow], rowCount: 1 };
      throw new Error('Unexpected pool query');
    },
    connect: async () => client,
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/workflows', createWorkflowRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');

  try {
    const origin = `http://127.0.0.1:${address.port}`;
    const response = await fetch(`${origin}/api/workflows/invoices/custom`, {
      method: 'POST',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
        Origin: origin,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        customerName: 'Test Customer',
        customerAddress: 'Noida',
        placeOfSupply: '09-Uttar Pradesh',
        items: [{
          description: 'Service', unit: 'Job', quantity: 1, unitPrice: 100,
          taxableValue: 100, gstRate: 18,
          cgstRate: 9, cgstAmount: 9, sgstRate: 9, sgstAmount: 9,
          igstRate: 0, igstAmount: 0, total: 118,
        }],
      }),
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'Unable to save manual invoice.' });
    assert.ok(statements.some((sql) => sql === 'BEGIN'));
    assert.ok(statements.some((sql) => sql.startsWith('INSERT INTO invoices')));
    assert.ok(statements.some((sql) => sql.startsWith('INSERT INTO invoice_items')));
    assert.ok(statements.some((sql) => sql === 'ROLLBACK'));
    assert.equal(statements.some((sql) => sql === 'COMMIT'), false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('manual Cash on Site payments enforce the aggregate per-job policy before inserting a payment', async () => {
  const adminRow = {
    id: '523e4567-e89b-42d3-a456-426614174004',
    email: 'admin@example.test',
    full_name: 'Test Admin',
    phone: '+919876543212',
    company_name: null,
    role: 'admin',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const invoiceId = '123e4567-e89b-42d3-a456-426614174000';
  const bookingId = '223e4567-e89b-42d3-a456-426614174000';
  const statements: Array<{ sql: string; values?: unknown[] }> = [];
  const persistedSettings = {
    ...OFFICIAL_COMPANY_DETAILS,
    paymentTerms: { ...OFFICIAL_COMPANY_DETAILS.paymentTerms, allowCashOnSite: true, cashOnSiteMaxLimit: 20000 },
  };
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      statements.push({ sql, values });
      if (sql.includes('FROM payment_records p JOIN invoices i')) return { rows: [], rowCount: 0 };
      if (sql.includes('FROM invoices WHERE id=$1 FOR UPDATE')) return {
        rows: [{ id: invoiceId, invoice_number: 'KK-INV-TEST', booking_id: bookingId, total: 50000, payment_status: 'Unpaid', metadata: {} }],
        rowCount: 1,
      };
      if (sql.includes("payment_mode='Cashfree'")) return { rows: [], rowCount: 0 };
      if (sql.includes('FROM app_settings')) return { rows: [{ setting_value: persistedSettings }], rowCount: 1 };
      if (sql.includes('FROM bookings WHERE id=$1 FOR UPDATE')) return { rows: [{ id: bookingId }], rowCount: 1 };
      if (sql.includes("payment_mode='Cash on Site'") && sql.includes('booking_id=$1')) {
        return { rows: [{ collected: '19000' }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => sql.includes('FROM user_sessions s')
      ? { rows: [adminRow], rowCount: 1 } : { rows: [], rowCount: 0 },
    connect: async () => client,
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/workflows', createWorkflowRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start Cash on Site policy test server');
  const origin = `http://127.0.0.1:${address.port}`;

  try {
    const response = await fetch(`${origin}/api/workflows/payments`, {
      method: 'POST',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
        Origin: origin,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        invoiceId, amount: 1001, paymentMode: 'Cash on Site',
        idempotencyKey: '323e4567-e89b-42d3-a456-426614174002', status: 'Paid',
      }),
    });
    assert.equal(response.status, 409);
    assert.match((await response.json()).error, /configured per-job limit/i);
    assert.ok(statements.some((entry) => entry.sql.includes('FROM app_settings')));
    assert.ok(statements.some((entry) => entry.sql.includes('FROM bookings WHERE id=$1 FOR UPDATE')));
    assert.ok(statements.some((entry) => entry.sql.includes("payment_mode='Cash on Site'") && entry.sql.includes('booking_id=$1')));
    assert.equal(statements.some((entry) => entry.sql.includes('INSERT INTO payment_records')), false);
    assert.equal(statements.some((entry) => entry.sql === 'ROLLBACK'), true);
    assert.equal(statements.some((entry) => entry.sql === 'COMMIT'), false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('manual payment idempotency keys and transaction references are serialized', async () => {
  const calls: Array<{ sql: string; values?: unknown[] }> = [];
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      calls.push({ sql, values });
      return { rows: [] };
    },
  } as any;
  const key = '123e4567-e89b-42d3-a456-426614174001';
  await lockPaymentIdempotencyKey(client, key, 'UPI-REF-123');
  assert.equal(calls.length, 2);
  assert.match(calls[0].sql, /pg_advisory_xact_lock/);
  assert.match(calls[0].sql, /hashtextextended/);
  assert.deepEqual(calls[0].values, [key]);
  assert.match(calls[1].sql, /lower\(\$1\)/);
  assert.deepEqual(calls[1].values, ['UPI-REF-123']);
  calls.length = 0;
  await lockPaymentIdempotencyKey(client, key);
  assert.equal(calls.length, 1);
});

test('pending Cashfree checkout is detected for an invoice before manual payment recording', async () => {
  const calls: Array<{ sql: string; values?: unknown[] }> = [];
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      calls.push({ sql, values });
      return { rows: [{ id: 'pending-payment' }] };
    },
  } as any;
  assert.equal(await hasPendingCashfreeCheckout(client, '123e4567-e89b-42d3-a456-426614174000'), true);
  assert.match(calls[0].sql, /payment_mode='Cashfree'/);
  assert.match(calls[0].sql, /status='Pending'/);
  assert.deepEqual(calls[0].values, ['123e4567-e89b-42d3-a456-426614174000']);
});

test('manual payment guard allows invoices without pending Cashfree checkout', async () => {
  const client = { query: async () => ({ rows: [] }) } as any;
  assert.equal(await hasPendingCashfreeCheckout(client, '123e4567-e89b-42d3-a456-426614174000'), false);
});

test('providers can only set operational booking stages', () => {
  for (const status of ['Under Review', 'Scheduled', 'In Progress', 'Completed', 'Awaiting Information']) {
    assert.equal(canProviderSetBookingStatus(status), true, status);
  }
  for (const status of ['Requested', 'Pending', 'Quote Sent', 'Accepted', 'Cancelled', 'Rejected']) {
    assert.equal(canProviderSetBookingStatus(status), false, status);
  }
});

test('providers can only move bookings forward through permitted operational transitions', () => {
  assert.equal(canProviderTransitionBookingStatus('Under Review', 'Scheduled'), true);
  assert.equal(canProviderTransitionBookingStatus('Accepted', 'Scheduled'), true);
  assert.equal(canProviderTransitionBookingStatus('Scheduled', 'In Progress'), true);
  assert.equal(canProviderTransitionBookingStatus('In Progress', 'Completed'), true);
  assert.equal(canProviderTransitionBookingStatus('In Progress', 'Awaiting Information'), true);
  assert.equal(canProviderTransitionBookingStatus('Awaiting Information', 'In Progress'), true);
  assert.equal(canProviderTransitionBookingStatus('Completed', 'In Progress'), false);
  assert.equal(canProviderTransitionBookingStatus('Cancelled', 'Scheduled'), false);
  assert.equal(canProviderTransitionBookingStatus('Rejected', 'In Progress'), false);
  assert.equal(canProviderTransitionBookingStatus('In Progress', 'Scheduled'), false);
  assert.equal(canProviderTransitionBookingStatus('Under Review', 'Completed'), false);
});

test('provider assignment locks an active provider account before locking its provider row', async () => {
  const calls: Array<{ sql: string; values?: unknown[] }> = [];
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      calls.push({ sql, values });
      if (sql.includes('SELECT user_id FROM service_providers')) return { rows: [{ user_id: 'user-1' }] };
      if (sql.includes('FROM user_accounts')) return { rows: [{ id: 'user-1' }] };
      return { rows: [{ id: 'provider-1', display_name: 'Provider One', user_id: 'user-1' }] };
    },
  } as any;
  const provider = await lockActiveProviderForAssignment(client, 'provider-1');
  assert.equal(provider?.id, 'provider-1');
  assert.equal(provider?.user_id, 'user-1');
  assert.match(calls[0].sql, /status='active'/);
  assert.match(calls[1].sql, /role='provider' AND status='active' FOR SHARE/);
  assert.match(calls[2].sql, /user_id IS NOT DISTINCT FROM \$2 FOR UPDATE/);
  assert.deepEqual(calls.map(call => call.values), [['provider-1'], ['user-1'], ['provider-1', 'user-1']]);
});

test('provider booking status guard rejects a provider whose linked account is inactive', async () => {
  const calls: string[] = [];
  const client = {
    query: async (sql: string) => {
      calls.push(sql);
      if (sql.includes('SELECT user_id FROM service_providers')) return { rows: [{ user_id: 'user-1' }] };
      if (sql.includes('FROM user_accounts')) return { rows: [] };
      return { rows: [{ id: 'provider-1', display_name: 'Provider One', user_id: 'user-1' }] };
    },
  } as any;
  const provider = await lockActiveProviderForAssignment(client, 'provider-1');
  assert.equal(provider, null);
  assert.equal(calls.length, 2);
  assert.match(calls[1], /role='provider' AND status='active' FOR SHARE/);
});

test('customers may reject only sent quotations while admins may reject drafts or sent quotes', () => {
  assert.equal(canRejectQuotation('customer', 'Sent'), true);
  assert.equal(canRejectQuotation('customer', 'Draft'), false);
  assert.equal(canRejectQuotation('customer', 'Approved'), false);
  assert.equal(canRejectQuotation('admin', 'Draft'), true);
  assert.equal(canRejectQuotation('admin', 'Sent'), true);
  assert.equal(canRejectQuotation('provider', 'Sent'), false);
});

test('customer quotation approval cannot reopen a completed, cancelled, or rejected booking', () => {
  for (const status of ['Completed', 'Cancelled', 'Rejected']) {
    assert.equal(canApproveQuotationForBooking('customer', status), false, status);
  }
  for (const status of ['Pending', 'Under Review', 'Quote Sent', 'Accepted', 'Scheduled', 'In Progress', 'Awaiting Information']) {
    assert.equal(canApproveQuotationForBooking('customer', status), true, status);
  }
  assert.equal(canApproveQuotationForBooking('customer', null), false);
  assert.equal(canApproveQuotationForBooking('admin', 'Cancelled'), true);
  assert.equal(canApproveQuotationForBooking('provider', 'Quote Sent'), false);
});



test('quotation creation preserves scheduled and active booking progress', () => {
  for (const status of ['Scheduled', 'In Progress', 'Awaiting Information']) {
    assert.equal(bookingStatusAfterQuotationSent(status), status);
  }
  for (const status of ['Pending', 'Under Review', 'Quote Sent', 'Accepted']) {
    assert.equal(bookingStatusAfterQuotationSent(status), 'Quote Sent');
  }
});

test('quotation approval preserves active and closed booking states', () => {
  for (const status of ['Scheduled', 'In Progress', 'Awaiting Information', 'Completed', 'Cancelled', 'Rejected']) {
    assert.equal(bookingStatusAfterQuotationApproved(status), status);
  }
  for (const status of ['Pending', 'Under Review', 'Quote Sent', 'Accepted']) {
    assert.equal(bookingStatusAfterQuotationApproved(status), 'Accepted');
  }
});

test('provider assignment is blocked for terminal booking states', () => {
  for (const status of ['Completed', 'Cancelled', 'Rejected']) assert.equal(canAssignProviderToBooking(status), false);
  for (const status of ['Pending', 'Under Review', 'Quote Sent', 'Accepted', 'Scheduled', 'In Progress', 'Awaiting Information']) assert.equal(canAssignProviderToBooking(status), true);
});


test('manual payment reconciliation locks the booking before recalculating aggregate totals', async () => {
  const calls: Array<{ sql: string; values?: unknown[] }> = [];
  const client = { query: async (sql: string, values?: unknown[]) => { calls.push({ sql, values }); return { rows: [] }; } } as any;
  await lockBookingForPaymentReconciliation(client, '123e4567-e89b-42d3-a456-426614174000');
  assert.match(calls[0].sql, /FROM bookings WHERE id=\$1 FOR UPDATE/);
  assert.deepEqual(calls[0].values, ['123e4567-e89b-42d3-a456-426614174000']);
});


test('customer workflow snapshot scopes every record collection to the authenticated customer', async () => {
  const customerId = '923e4567-e89b-42d3-a456-426614174008';
  const customerRow = {
    id: customerId,
    email: 'customer@example.test',
    full_name: 'Test Customer',
    phone: '+919876543210',
    company_name: null,
    role: 'customer',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const queries: Array<{ sql: string; values?: unknown[] }> = [];
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      if (sql.includes('FROM user_sessions s')) return { rows: [customerRow], rowCount: 1 };
      queries.push({ sql, values });
      return { rows: [], rowCount: 0 };
    },
  } as unknown as Pool;
  const app = express();
  app.use('/api/workflows', createWorkflowRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');

  try {
    const origin = `http://127.0.0.1:${address.port}`;
    const response = await fetch(`${origin}/api/workflows/snapshot`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session` },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      bookings: [], quotations: [], invoices: [], payments: [], providers: [],
    });
    assert.equal(queries.length, 4);
    for (const query of queries) {
      assert.deepEqual(query.values, [customerId]);
    }
    assert.match(queries[0].sql, /WHERE b\.customer_user_id=\$1/);
    assert.match(queries[1].sql, /WHERE q\.customer_user_id=\$1/);
    assert.match(queries[2].sql, /WHERE i\.customer_user_id=\$1/);
    assert.match(queries[3].sql, /WHERE i\.customer_user_id=\$1 OR \(p\.customer_user_id=\$1 AND p\.invoice_id IS NULL\)/);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('workflow snapshot database failures return a generic no-store response without leaking database details', async () => {
  const customerId = '323e4567-e89b-42d3-a456-426614174002';
  const customerRow = {
    id: customerId,
    email: 'customer@example.test',
    full_name: 'Test Customer',
    phone: '+919876543210',
    company_name: null,
    role: 'customer',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions s')) return { rows: [customerRow], rowCount: 1 };
      throw new Error('sensitive database connection diagnostic');
    },
  } as unknown as Pool;
  const app = express();
  app.use('/api/workflows', createWorkflowRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/workflows/snapshot`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session` },
    });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const payload = await response.json() as Record<string, unknown>;
    assert.deepEqual(payload, { error: 'Unable to load workflow records.' });
    assert.equal(JSON.stringify(payload).includes('sensitive database connection diagnostic'), false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('quotation creation cannot reopen a completed booking', async () => {
  const adminId = '523e4567-e89b-42d3-a456-426614174004';
  const adminRow = {
    id: adminId,
    email: 'admin@example.test',
    full_name: 'Test Admin',
    phone: '+919876543212',
    company_name: null,
    role: 'admin',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const bookingId = '123e4567-e89b-42d3-a456-426614174000';
  const calls: string[] = [];
  const client = {
    query: async (sql: string) => {
      calls.push(sql);
      if (sql.includes('FROM bookings WHERE id=$1 FOR UPDATE')) {
        return {
          rows: [{
            id: bookingId,
            booking_number: 'KK-BK-TEST',
            status: 'Completed',
            customer_user_id: null,
            customer_name: 'Test Customer',
            customer_phone: '+919876543213',
            customer_email: 'customer@example.test',
            location: 'Test Location',
            assigned_provider_id: null,
          }],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 0 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions s')) return { rows: [adminRow], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    },
    connect: async () => client,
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
    const response = await fetch(`${baseUrl}/api/workflows/quotations`, {
      method: 'POST',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
        Origin: baseUrl,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        bookingId,
        validUntil: '2099-01-01',
        serviceCategory: 'Fabrication',
        placeOfSupply: '09-Uttar Pradesh',
        items: [{ description: 'Fabrication work', hsnSac: '7308', quantity: 1, unit: 'unit', unitPrice: 100, type: 'labour' }],
        discount: 0,
        gstRate: 18,
        terms: [],
        status: 'Sent',
      }),
    });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), {
      error: 'Completed, cancelled or rejected bookings cannot receive new quotations.',
    });
    assert.ok(calls.includes('BEGIN'));
    assert.ok(calls.includes('ROLLBACK'));
    assert.equal(calls.some((sql) => sql.includes('INSERT INTO quotations')), false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('quotation creation persists GST place of supply in metadata for invoice conversion', async () => {
  const adminId = '523e4567-e89b-42d3-a456-426614174004';
  const adminRow = {
    id: adminId, email: 'admin@example.test', full_name: 'Test Admin',
    phone: '+919876543212', company_name: null, role: 'admin', status: 'active',
    password_hash: 'not-used', created_at: new Date('2026-12-18T00:00:00.000Z'), last_login_at: null,
  };
  const bookingId = '123e4567-e89b-42d3-a456-426614174000';
  let savedMetadata: Record<string, unknown> | undefined;
  const client = {
    query: async (sql: string, params?: unknown[]) => {
      if (sql.includes('FROM bookings WHERE id=$1 FOR UPDATE')) return {
        rows: [{
          id: bookingId, booking_number: 'KK-BK-TEST', status: 'Pending',
          customer_user_id: null, customer_name: 'Test Customer',
          customer_phone: '+919876543213', customer_email: 'customer@example.test',
          location: 'Test Location', assigned_provider_id: null,
        }], rowCount: 1,
      };
      if (sql.includes('INSERT INTO quotations')) {
        savedMetadata = JSON.parse(String(params?.[11]));
        return { rows: [{ id: 'a23e4567-e89b-42d3-a456-426614174009', metadata: savedMetadata }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => sql.includes('FROM user_sessions s')
      ? { rows: [adminRow], rowCount: 1 } : { rows: [], rowCount: 0 },
    connect: async () => client,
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
    const response = await fetch(`${baseUrl}/api/workflows/quotations`, {
      method: 'POST',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
        Origin: baseUrl,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        bookingId, validUntil: '2099-01-01', serviceCategory: 'Fabrication',
        placeOfSupply: '09-Uttar Pradesh',
        items: [{ description: 'Fabrication work', hsnSac: '7308', quantity: 1, unit: 'unit', unitPrice: 100, type: 'labour' }],
        discount: 0, gstRate: 18, terms: [], status: 'Draft',
      }),
    });
    assert.equal(response.status, 201);
    assert.equal(savedMetadata?.placeOfSupply, '09-Uttar Pradesh');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('quotation creation hides unassigned booking state from providers', async () => {
  const providerUserId = '623e4567-e89b-42d3-a456-426614174005';
  const otherUserId = '723e4567-e89b-42d3-a456-426614174006';
  const providerRow = {
    id: providerUserId,
    email: 'provider@example.test',
    full_name: 'Test Provider',
    phone: '+919876543214',
    company_name: null,
    role: 'provider',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const bookingId = '123e4567-e89b-42d3-a456-426614174000';
  const providerId = '823e4567-e89b-42d3-a456-426614174007';
  const calls: string[] = [];
  const client = {
    query: async (sql: string) => {
      calls.push(sql);
      if (sql.includes('FROM bookings WHERE id=$1 FOR UPDATE')) {
        return {
          rows: [{
            id: bookingId,
            booking_number: 'KK-BK-TEST',
            status: 'Completed',
            customer_user_id: null,
            customer_name: 'Test Customer',
            customer_phone: '+919876543213',
            customer_email: 'customer@example.test',
            location: 'Test Location',
            assigned_provider_id: providerId,
          }],
          rowCount: 1,
        };
      }
      if (sql.includes('SELECT user_id FROM service_providers')) {
        return { rows: [{ user_id: otherUserId }], rowCount: 1 };
      }
      if (sql.includes('FROM user_accounts')) return { rows: [{ id: otherUserId }], rowCount: 1 };
      if (sql.includes('FROM service_providers') && sql.includes('FOR UPDATE')) {
        return { rows: [{ id: providerId, display_name: 'Other Provider', user_id: otherUserId }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions s')) return { rows: [providerRow], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    },
    connect: async () => client,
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
    const response = await fetch(`${baseUrl}/api/workflows/quotations`, {
      method: 'POST',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
        Origin: baseUrl,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        bookingId,
        validUntil: '2099-01-01',
        serviceCategory: 'Fabrication',
        placeOfSupply: '09-Uttar Pradesh',
        items: [{ description: 'Fabrication work', hsnSac: '7308', quantity: 1, unit: 'unit', unitPrice: 100, type: 'labour' }],
        discount: 0,
        gstRate: 18,
        terms: [],
        status: 'Sent',
      }),
    });
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: 'Booking not found.' });
    assert.equal(calls.some((sql) => sql.includes('INSERT INTO quotations')), false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('customers cannot approve another customer quotation', async () => {
  const customerId = '323e4567-e89b-42d3-a456-426614174002';
  const otherCustomerId = '423e4567-e89b-42d3-a456-426614174003';
  const customerRow = {
    id: customerId,
    email: 'customer@example.test',
    full_name: 'Test Customer',
    phone: '+919876543210',
    company_name: null,
    role: 'customer',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const quotationId = 'a23e4567-e89b-42d3-a456-426614174009';
  const calls: string[] = [];
  const client = {
    query: async (sql: string) => {
      calls.push(sql);
      if (sql.includes('FROM quotations WHERE id=$1 FOR UPDATE')) {
        return {
          rows: [{
            id: quotationId,
            booking_id: null,
            customer_user_id: otherCustomerId,
            status: 'Sent',
            valid_until: '2099-01-01',
            total: 100,
            metadata: {},
          }],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 0 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions s')) return { rows: [customerRow], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    },
    connect: async () => client,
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
    const response = await fetch(`${baseUrl}/api/workflows/quotations/${quotationId}/approve`, {
      method: 'POST',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
        Origin: baseUrl,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), {
      error: 'Only an admin or the customer associated with this quotation can approve it.',
    });
    assert.ok(calls.includes('BEGIN'));
    assert.ok(calls.includes('ROLLBACK'));
    assert.equal(calls.some((sql) => sql.includes("SET status='Approved'")), false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('admin approval marks a quotation approved without reopening a cancelled booking', async () => {
  const adminId = '923e4567-e89b-42d3-a456-426614174008';
  const adminRow = {
    id: adminId,
    email: 'admin@example.test',
    full_name: 'Test Admin',
    phone: '+919876543215',
    company_name: null,
    role: 'admin',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const quotationId = 'a23e4567-e89b-42d3-a456-426614174009';
  const bookingId = 'b23e4567-e89b-42d3-a456-426614174010';
  const calls: string[] = [];
  const client = {
    query: async (sql: string) => {
      calls.push(sql);
      if (sql.includes('FROM quotations WHERE id=$1 FOR UPDATE')) {
        return { rows: [{
          id: quotationId,
          booking_id: bookingId,
          customer_user_id: null,
          status: 'Sent',
          valid_until: '2099-01-01',
          total: '100',
          metadata: { items: [{ description: 'Test item' }] },
        }], rowCount: 1 };
      }
      if (sql.includes('FROM bookings WHERE id=$1 FOR UPDATE')) {
        return { rows: [{ id: bookingId, status: 'Cancelled' }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions s')) return { rows: [adminRow], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    },
    connect: async () => client,
  } as unknown as Pool;
  const app = express();
  app.use('/api/workflows', createWorkflowRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const response = await fetch(`${baseUrl}/api/workflows/quotations/${quotationId}/approve`, {
      method: 'POST',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
        Origin: baseUrl,
      },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      success: true,
      quotationId,
      status: 'Approved',
    });
    assert.ok(calls.some((sql) => sql.includes("UPDATE quotations SET status='Approved'")));
    assert.equal(calls.some((sql) => sql.includes('UPDATE bookings SET status=')), false);
    assert.ok(calls.includes('COMMIT'));
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});



test('expired quotation approval records an audit event transactionally', async () => {
  const adminId = '923e4567-e89b-42d3-a456-426614174008';
  const adminRow = {
    id: adminId, email: 'admin@example.test', full_name: 'Test Admin',
    phone: '+919876543215', company_name: null, role: 'admin', status: 'active',
    password_hash: 'not-used', created_at: new Date('2026-12-18T00:00:00.000Z'), last_login_at: null,
  };
  const quotationId = 'a23e4567-e89b-42d3-a456-426614174009';
  const calls: string[] = [];
  const client = {
    query: async (sql: string) => {
      calls.push(sql);
      if (sql.includes('FROM quotations WHERE id=$1 FOR UPDATE')) {
        return { rows: [{
          id: quotationId, booking_id: null, customer_user_id: null, status: 'Sent',
          valid_until: '2000-01-01', total: '100', metadata: { items: [{ description: 'Test item' }] },
        }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => sql.includes('FROM user_sessions s')
      ? { rows: [adminRow], rowCount: 1 } : { rows: [], rowCount: 0 },
    connect: async () => client,
  } as unknown as Pool;
  const app = express();
  app.use('/api/workflows', createWorkflowRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const response = await fetch(`${baseUrl}/api/workflows/quotations/${quotationId}/approve`, {
      method: 'POST',
      headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session`, Origin: baseUrl },
    });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: 'Quotation has expired.' });
    assert.ok(calls.some((sql) => sql.includes("UPDATE quotations SET status='Expired'")));
    assert.ok(calls.some((sql) => sql.includes("'quotation.expired'")));
    assert.ok(calls.includes('COMMIT'));
    assert.equal(calls.includes('ROLLBACK'), false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('expired quotation status rolls back when its audit event cannot be recorded', async () => {
  const adminId = '923e4567-e89b-42d3-a456-426614174008';
  const adminRow = {
    id: adminId, email: 'admin@example.test', full_name: 'Test Admin',
    phone: '+919876543215', company_name: null, role: 'admin', status: 'active',
    password_hash: 'not-used', created_at: new Date('2026-12-18T00:00:00.000Z'), last_login_at: null,
  };
  const quotationId = 'a23e4567-e89b-42d3-a456-426614174009';
  const calls: string[] = [];
  const client = {
    query: async (sql: string) => {
      calls.push(sql);
      if (sql.includes('FROM quotations WHERE id=$1 FOR UPDATE')) {
        return { rows: [{
          id: quotationId, booking_id: null, customer_user_id: null, status: 'Sent',
          valid_until: '2000-01-01', total: '100', metadata: { items: [{ description: 'Test item' }] },
        }], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO audit_log')) throw new Error('audit unavailable');
      return { rows: [], rowCount: 1 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => sql.includes('FROM user_sessions s')
      ? { rows: [adminRow], rowCount: 1 } : { rows: [], rowCount: 0 },
    connect: async () => client,
  } as unknown as Pool;
  const app = express();
  app.use('/api/workflows', createWorkflowRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const response = await fetch(`${baseUrl}/api/workflows/quotations/${quotationId}/approve`, {
      method: 'POST',
      headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session`, Origin: baseUrl },
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'Unable to approve quotation.' });
    assert.ok(calls.some((sql) => sql.includes("UPDATE quotations SET status='Expired'")));
    assert.ok(calls.some((sql) => sql.includes('INSERT INTO audit_log')));
    assert.ok(calls.includes('ROLLBACK'));
    assert.equal(calls.includes('COMMIT'), false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('customers cannot reject another customer quotation', async () => {
  const customerId = '323e4567-e89b-42d3-a456-426614174002';
  const otherCustomerId = '423e4567-e89b-42d3-a456-426614174003';
  const customerRow = {
    id: customerId,
    email: 'customer@example.test',
    full_name: 'Test Customer',
    phone: '+919876543210',
    company_name: null,
    role: 'customer',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const quotationId = 'a23e4567-e89b-42d3-a456-426614174009';
  const calls: string[] = [];
  const client = {
    query: async (sql: string) => {
      calls.push(sql);
      if (sql.includes('FROM quotations WHERE id=$1 FOR UPDATE')) {
        return {
          rows: [{
            id: quotationId,
            booking_id: null,
            customer_user_id: otherCustomerId,
            status: 'Sent',
          }],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 0 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions s')) return { rows: [customerRow], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    },
    connect: async () => client,
  } as unknown as Pool;
  const app = express();
  app.use('/api/workflows', createWorkflowRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const response = await fetch(`${baseUrl}/api/workflows/quotations/${quotationId}/reject`, {
      method: 'POST',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
        Origin: baseUrl,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), {
      error: 'Only an admin or the customer associated with this quotation can reject it.',
    });
    assert.ok(calls.includes('BEGIN'));
    assert.ok(calls.includes('ROLLBACK'));
    assert.equal(calls.some((sql) => sql.includes("SET status='Rejected'")), false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('provider assignment rejects completed bookings before looking up a provider', async () => {
  const adminId = '923e4567-e89b-42d3-a456-426614174008';
  const adminRow = {
    id: adminId, email: 'admin@example.test', full_name: 'Test Admin',
    phone: '+919876543215', company_name: null, role: 'admin', status: 'active',
    password_hash: 'not-used', created_at: new Date('2026-12-18T00:00:00.000Z'), last_login_at: null,
  };
  const bookingId = '123e4567-e89b-42d3-a456-426614174000';
  const calls: string[] = [];
  const client = {
    query: async (sql: string) => {
      calls.push(sql);
      if (sql.includes('SELECT id,status,metadata FROM bookings')) {
        return { rows: [{ id: bookingId, status: 'Completed', metadata: {} }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => sql.includes('FROM user_sessions s')
      ? { rows: [adminRow], rowCount: 1 } : { rows: [], rowCount: 0 },
    connect: async () => client,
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
    const response = await fetch(`${baseUrl}/api/workflows/bookings/${bookingId}/assign-provider`, {
      method: 'PATCH',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
        Origin: baseUrl,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ providerId: '823e4567-e89b-42d3-a456-426614174007' }),
    });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), {
      error: 'Providers cannot be assigned to completed, cancelled or rejected bookings.',
    });
    assert.ok(calls.includes('BEGIN'));
    assert.ok(calls.includes('ROLLBACK'));
    assert.equal(calls.some((sql) => sql.includes('SELECT user_id FROM service_providers')), false);
    assert.equal(calls.some((sql) => sql.includes('UPDATE bookings SET assigned_provider_id')), false);
    assert.equal(calls.includes('COMMIT'), false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('admin provider assignment moves a pending booking to Under Review and audits the assignment', async () => {
  const adminId = '923e4567-e89b-42d3-a456-426614174008';
  const providerId = '823e4567-e89b-42d3-a456-426614174007';
  const providerUserId = '723e4567-e89b-42d3-a456-426614174006';
  const bookingId = '123e4567-e89b-42d3-a456-426614174000';
  const adminRow = {
    id: adminId, email: 'admin@example.test', full_name: 'Test Admin',
    phone: '+919876543215', company_name: null, role: 'admin', status: 'active',
    password_hash: 'not-used', created_at: new Date('2026-12-18T00:00:00.000Z'), last_login_at: null,
  };
  const calls: Array<{ sql: string; values?: unknown[] }> = [];
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      calls.push({ sql, values });
      if (sql.includes('SELECT id,status,metadata FROM bookings')) {
        return { rows: [{ id: bookingId, status: 'Pending', metadata: { source: 'website' } }], rowCount: 1 };
      }
      if (sql.includes('SELECT user_id FROM service_providers')) {
        return { rows: [{ user_id: providerUserId }], rowCount: 1 };
      }
      if (sql.includes('FROM user_accounts')) {
        return { rows: [{ id: providerUserId }], rowCount: 1 };
      }
      if (sql.includes('FROM service_providers') && sql.includes('FOR UPDATE')) {
        return { rows: [{ id: providerId, display_name: 'Provider One', user_id: providerUserId }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => sql.includes('FROM user_sessions s')
      ? { rows: [adminRow], rowCount: 1 } : { rows: [], rowCount: 0 },
    connect: async () => client,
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
    const response = await fetch(`${baseUrl}/api/workflows/bookings/${bookingId}/assign-provider`, {
      method: 'PATCH',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
        Origin: baseUrl,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ providerId }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      success: true, bookingId, providerId, providerName: 'Provider One',
      status: 'Under Review', statusNotes: 'Provider Provider One assigned to this booking.',
    });
    const update = calls.find((call) => call.sql.includes('UPDATE bookings SET assigned_provider_id'));
    assert.deepEqual(update?.values, [
      bookingId, providerId, 'Under Review',
      JSON.stringify({ source: 'website', statusNotes: 'Provider Provider One assigned to this booking.' }),
    ]);
    assert.ok(calls.some((call) => call.sql.includes("'booking.provider_assigned'")));
    assert.ok(calls.some((call) => call.sql === 'COMMIT'));
    assert.equal(calls.some((call) => call.sql === 'ROLLBACK'), false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('Cashfree SDK loader removes failed or unusable script tags so checkout can be retried', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/components/payment/PaymentModal.tsx', import.meta.url), 'utf8');
  assert.match(source, /const reusable = existing && existing\.dataset\.loaded !== 'true' \? existing : null/);
  assert.match(source, /script\.onerror = \(\) => \{\s*script\.remove\(\);/);
  assert.match(source, /script\.remove\(\);\s*reject\(new Error\('Cashfree checkout SDK did not initialize\.'/);
});


test('quotation modal synchronously locks approve, reject and invoice conversion actions', async () => {
  const { readFile } = await import('node:fs/promises');
  const modal = await readFile(new URL('../src/components/invoicing/QuotationModal.tsx', import.meta.url), 'utf8');
  assert.ok(modal.includes('const savingRef = React.useRef(false);'));
  assert.equal(modal.split('if (savingRef.current) return;').length - 1, 3);
  assert.equal(modal.split('savingRef.current = true;').length - 1, 3);
  assert.equal(modal.split('savingRef.current = false;').length - 1, 3);
});


test('admin invoice payment-status changes persist, audit, and reject invoices with successful payments', async () => {
  const adminRow = {
    id: '523e4567-e89b-42d3-a456-426614174004',
    email: 'admin@example.test',
    full_name: 'Test Admin',
    phone: '+919876543212',
    company_name: null,
    role: 'admin',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const invoiceId = '123e4567-e89b-42d3-a456-426614174000';
  const statements: string[] = [];
  let paidAmount = '0';
  let updatedStatus = '';
  const client = {
    query: async (sql: string, values: unknown[] = []) => {
      const normalized = sql.trim();
      statements.push(normalized);
      if (normalized.startsWith('SELECT id, payment_status FROM invoices')) {
        return { rows: [{ id: invoiceId, payment_status: 'Unpaid' }], rowCount: 1 };
      }
      if (normalized.includes('AS paid_amount')) return { rows: [{ paid_amount: paidAmount }], rowCount: 1 };
      if (normalized.includes("payment_mode='Cashfree'")) return { rows: [], rowCount: 0 };
      if (normalized.startsWith('UPDATE invoices SET payment_status')) {
        updatedStatus = String(values[1]);
        return { rows: [], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => sql.includes('FROM user_sessions s')
      ? { rows: [adminRow], rowCount: 1 }
      : { rows: [], rowCount: 0 },
    connect: async () => client,
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/workflows', createWorkflowRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');

  try {
    const origin = `http://127.0.0.1:${address.port}`;
    const request = () => fetch(`${origin}/api/workflows/invoices/${invoiceId}/payment-status`, {
      method: 'PATCH',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
        Origin: origin,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'Cancelled' }),
    });
    const success = await request();
    assert.equal(success.status, 200);
    assert.deepEqual(await success.json(), { invoiceId, paymentStatus: 'Cancelled' });
    assert.equal(updatedStatus, 'Cancelled');
    assert.ok(statements.includes('BEGIN'));
    assert.ok(statements.some((sql) => sql.startsWith('INSERT INTO audit_log')));
    assert.ok(statements.includes('COMMIT'));

    paidAmount = '0.01';
    const blocked = await request();
    assert.equal(blocked.status, 409);
    assert.match((await blocked.json()).error, /recorded payments/i);
    assert.equal(updatedStatus, 'Cancelled');
    assert.equal(statements.filter((sql) => sql === 'ROLLBACK').length, 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('admin manual payment rolls back payment and invoice updates when audit logging fails', async () => {
  const adminRow = {
    id: '523e4567-e89b-42d3-a456-426614174004',
    email: 'admin@example.test',
    full_name: 'Test Admin',
    phone: '+919876543212',
    company_name: null,
    role: 'admin',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const invoiceId = '123e4567-e89b-42d3-a456-426614174000';
  const bookingId = '223e4567-e89b-42d3-a456-426614174000';
  const statements: string[] = [];
  let released = false;
  const client = {
    query: async (sql: string) => {
      const normalized = sql.trim();
      statements.push(normalized);
      if (normalized.includes('FROM payment_records p JOIN invoices i')) {
        return { rows: [], rowCount: 0 };
      }
      if (normalized.startsWith('SELECT id,invoice_number,booking_id,total,payment_status,metadata FROM invoices')) {
        return {
          rows: [{
            id: invoiceId,
            invoice_number: 'KK-INV-TEST',
            booking_id: bookingId,
            total: '500.00',
            payment_status: 'Unpaid',
            metadata: {},
          }],
          rowCount: 1,
        };
      }
      if (normalized.includes("payment_mode='Cashfree'")) return { rows: [], rowCount: 0 };
      if (normalized.startsWith('SELECT COALESCE(SUM(amount),0) AS paid FROM payment_records')) {
        return { rows: [{ paid: '0' }], rowCount: 1 };
      }
      if (normalized.startsWith('SELECT id FROM bookings WHERE id=$1 FOR UPDATE')) {
        return { rows: [{ id: bookingId }], rowCount: 1 };
      }
      if (normalized.includes('FROM payment_records WHERE booking_id=$1') && normalized.includes('AS billed')) {
        return { rows: [{ paid: '100.00', billed: '500.00' }], rowCount: 1 };
      }
      if (normalized.startsWith('INSERT INTO payment_records')) {
        return {
          rows: [{
            id: '623e4567-e89b-42d3-a456-426614174004',
            receipt_number: 'KK-REC-TEST',
            booking_id: null,
            invoice_id: invoiceId,
            amount: '100.00',
            currency: 'INR',
            payment_mode: 'UPI',
            status: 'Paid',
          }],
          rowCount: 1,
        };
      }
      if (normalized.startsWith('INSERT INTO audit_log')) {
        throw new Error('audit storage unavailable');
      }
      return { rows: [], rowCount: 1 };
    },
    release: () => { released = true; },
  };
  const pool = {
    query: async (sql: string) => sql.includes('FROM user_sessions s')
      ? { rows: [adminRow], rowCount: 1 }
      : { rows: [], rowCount: 0 },
    connect: async () => client,
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/workflows', createWorkflowRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start manual payment audit failure test server');

  try {
    const origin = `http://127.0.0.1:${address.port}`;
    const response = await fetch(`${origin}/api/workflows/payments`, {
      method: 'POST',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
        Origin: origin,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        invoiceId,
        amount: 100,
        paymentMode: 'UPI',
        idempotencyKey: '723e4567-e89b-42d3-a456-426614174004',
        status: 'Paid',
      }),
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'Unable to record payment.' });
    assert.ok(statements.includes('BEGIN'));
    assert.ok(statements.some((sql) => sql.startsWith('INSERT INTO payment_records')));
    assert.ok(statements.some((sql) => sql.startsWith('UPDATE invoices SET payment_status')));
    assert.ok(statements.some((sql) => sql.startsWith('UPDATE bookings SET payment_status')));
    assert.ok(statements.some((sql) => sql.startsWith('INSERT INTO audit_log')));
    const bookingLockIndex = statements.findIndex((sql) => sql.startsWith('SELECT id FROM bookings WHERE id=$1 FOR UPDATE'));
    const bookingTotalsIndex = statements.findIndex((sql) => sql.includes('FROM payment_records WHERE booking_id=$1') && sql.includes('AS billed'));
    assert.ok(bookingLockIndex >= 0 && bookingLockIndex < bookingTotalsIndex);
    assert.ok(statements.includes('ROLLBACK'));
    assert.equal(statements.includes('COMMIT'), false);
    assert.equal(released, true);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('server-side lead conversion lookup excludes unpublished CMS drafts but keeps legacy services bookable', async () => {
  const { readFile } = await import('node:fs/promises');
  const workflowRoutes = await readFile(new URL('../src/server/workflowRoutes.ts', import.meta.url), 'utf8');
  assert.match(
    workflowRoutes,
    /WHERE c\.content_key='public_bundle' AND c\.is_public=true\s+AND COALESCE\(\(item->>'published'\)::boolean, true\) = true\s+AND lower\(item->>'name'\)=lower\(\$1\)/,
  );
});


test('authenticated customer snapshots are constrained to the same account', () => {
  const customerId = '323e4567-e89b-42d3-a456-426614174002';
  const snapshot = {
    bookings: [{ customer_user_id: customerId }],
    quotations: [{ customer_user_id: customerId }],
    invoices: [{ customer_user_id: customerId }],
    payments: [{ invoice_id: null, customer_user_id: customerId }],
    providers: [],
  };
  assert.doesNotThrow(() => assertWorkflowSnapshotScope(snapshot, 'customer', customerId));
  assert.throws(() => assertWorkflowSnapshotScope({
    ...snapshot, bookings: [{ customer_user_id: 'other-customer' }],
  }, 'customer', customerId), /Customer bookings must belong/);
  assert.throws(() => assertWorkflowSnapshotScope({
    ...snapshot, providers: [{ id: 'provider-1' }],
  }, 'customer', customerId), /must not expose the provider directory/);
  assert.throws(() => assertWorkflowSnapshotScope({
    ...snapshot, payments: [{ invoice_id: null, customer_user_id: 'other-customer' }],
  }, 'customer', customerId), /Customer payments must be linked/);
  assert.throws(() => assertWorkflowSnapshotScope({
    ...snapshot, payments: [{ invoice_id: 'invoice-owned-by-another-customer', customer_user_id: customerId }],
  }, 'customer', customerId), /Customer payments must be linked/);
  assert.doesNotThrow(() => assertWorkflowSnapshotScope({
    ...snapshot,
    invoices: [{ id: 'customer-invoice-1', customer_user_id: customerId }],
    payments: [{ invoice_id: 'customer-invoice-1', customer_user_id: null }],
  }, 'customer', customerId));
});

test('authenticated provider snapshots expose only their profile and assigned bookings', () => {
  const providerUserId = '423e4567-e89b-42d3-a456-426614174003';
  const providerId = '823e4567-e89b-42d3-a456-426614174007';
  const snapshot = {
    bookings: [{ id: 'booking-1', assigned_provider_id: providerId }],
    quotations: [{ booking_id: 'booking-1' }],
    invoices: [],
    payments: [],
    providers: [{ id: providerId, user_id: providerUserId }],
  };
  assert.doesNotThrow(() => assertWorkflowSnapshotScope(snapshot, 'provider', providerUserId));
  assert.throws(() => assertWorkflowSnapshotScope({
    ...snapshot, bookings: [{ assigned_provider_id: 'other-provider' }],
  }, 'provider', providerUserId), /only bookings assigned/);
  assert.throws(() => assertWorkflowSnapshotScope({
    ...snapshot, quotations: [{ booking_id: 'booking-owned-by-another-provider' }],
  }, 'provider', providerUserId), /Provider quotations must belong/);
  assert.throws(() => assertWorkflowSnapshotScope({
    ...snapshot, providers: [{ id: providerId, user_id: 'other-user' }],
  }, 'provider', providerUserId), /authenticated provider/);
  assert.throws(() => assertWorkflowSnapshotScope({
    ...snapshot, providers: [],
  }, 'provider', providerUserId), /exactly one active profile/);
  assert.throws(() => assertWorkflowSnapshotScope({
    ...snapshot, providers: [snapshot.providers[0], { id: 'duplicate-provider', user_id: providerUserId }],
  }, 'provider', providerUserId), /exactly one active profile/);
  assert.throws(() => assertWorkflowSnapshotScope({
    ...snapshot, invoices: [{ id: 'invoice-1' }],
  }, 'provider', providerUserId), /must not expose invoice collections/);
  assert.throws(() => assertWorkflowSnapshotScope({
    ...snapshot, payments: [{ id: 'payment-1' }],
  }, 'provider', providerUserId), /must not expose payment collections/);
});


test('assigned Partner can submit a future site visit proposal without changing booking status or appointment', async () => {
  const providerUserId = '523e4567-e89b-42d3-a456-426614174004';
  const providerProfileId = '823e4567-e89b-42d3-a456-426614174007';
  const bookingId = '723e4567-e89b-42d3-a456-426614174006';
  const providerRow = {
    id: providerUserId, email: 'provider@example.test', full_name: 'Test Partner',
    phone: '+919876543210', company_name: null, role: 'provider', status: 'active',
    password_hash: 'not-used', created_at: new Date('2026-12-18T00:00:00.000Z'), last_login_at: null,
  };
  const statements: Array<{ sql: string; values?: unknown[] }> = [];
  const bookingRow = {
    id: bookingId, status: 'Scheduled', assigned_provider_id: providerProfileId,
    metadata: { existingFlag: 'keep-me' },
  };
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      statements.push({ sql, values });
      if (sql.includes('SELECT id, status, assigned_provider_id, metadata')) return { rows: [bookingRow], rowCount: 1 };
      if (sql.includes('SELECT user_id FROM service_providers')) return { rows: [{ user_id: providerUserId }], rowCount: 1 };
      if (sql.includes('SELECT id FROM user_accounts')) return { rows: [{ id: providerUserId }], rowCount: 1 };
      if (sql.includes('SELECT id,display_name,user_id FROM service_providers')) {
        return { rows: [{ id: providerProfileId, display_name: 'Test Partner', user_id: providerUserId }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => sql.includes('FROM user_sessions s')
      ? { rows: [providerRow], rowCount: 1 }
      : { rows: [], rowCount: 0 },
    connect: async () => client,
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/workflows', createWorkflowRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');

  try {
    const origin = `http://127.0.0.1:${address.port}`;
    const response = await fetch(`${origin}/api/workflows/bookings/${bookingId}/site-visit-proposal`, {
      method: 'PATCH',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
        Origin: origin,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        visitDate: '2099-04-19',
        timeSlot: '09:00-12:00',
        notes: 'Bring measuring equipment.',
      }),
    });
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.proposal.status, 'pending');
    assert.equal(payload.proposal.requestedBy, providerUserId);
    assert.ok(statements.some((item) => item.sql.includes('booking.site_visit_proposed')));
    const update = statements.find((item) => item.sql.includes('UPDATE bookings SET metadata'));
    assert.ok(update);
    const metadata = JSON.parse(String(update.values?.[1]));
    assert.equal(metadata.existingFlag, 'keep-me');
    assert.equal(metadata.partnerSiteVisitProposal.visitDate, '2099-04-19');
    assert.equal(metadata.partnerSiteVisitProposal.status, 'pending');
    assert.ok(statements.some((item) => item.sql === 'COMMIT'));
    assert.equal(statements.some((item) => item.sql.includes('UPDATE bookings SET status=')), false);
    assert.equal(statements.some((item) => item.sql.includes('scheduled_at =')), false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('Admin can confirm a pending Partner site visit proposal and the decision is audited', async () => {
  const adminId = '123e4567-e89b-42d3-a456-426614174001';
  const bookingId = '723e4567-e89b-42d3-a456-426614174006';
  const adminRow = {
    id: adminId, email: 'admin@example.test', full_name: 'Test Admin',
    phone: null, company_name: null, role: 'admin', status: 'active',
    password_hash: 'not-used', created_at: new Date('2026-12-18T00:00:00.000Z'), last_login_at: null,
  };
  const statements: Array<{ sql: string; values?: unknown[] }> = [];
  const pendingProposal = {
    visitDate: '2099-04-19', timeSlot: '09:00-12:00', notes: 'Bring measuring equipment.',
    status: 'pending', requestedAt: '2027-01-02T10:00:00.000Z', requestedBy: '523e4567-e89b-42d3-a456-426614174004',
  };
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      statements.push({ sql, values });
      if (sql.includes('SELECT id, status, metadata FROM bookings')) {
        return { rows: [{ id: bookingId, status: 'Scheduled', metadata: { partnerSiteVisitProposal: pendingProposal } }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => sql.includes('FROM user_sessions s')
      ? { rows: [adminRow], rowCount: 1 }
      : { rows: [], rowCount: 0 },
    connect: async () => client,
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/workflows', createWorkflowRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');

  try {
    const origin = `http://127.0.0.1:${address.port}`;
    const response = await fetch(`${origin}/api/workflows/bookings/${bookingId}/site-visit-proposal/review`, {
      method: 'PATCH',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
        Origin: origin,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ decision: 'confirmed', notes: 'Confirmed after customer coordination.' }),
    });
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.proposal.status, 'confirmed');
    assert.equal(payload.proposal.reviewedBy, adminId);
    const update = statements.find((item) => item.sql.includes('UPDATE bookings SET metadata'));
    assert.ok(update);
    const metadata = JSON.parse(String(update.values?.[1]));
    assert.equal(metadata.partnerSiteVisitProposal.status, 'confirmed');
    assert.equal(metadata.partnerSiteVisitProposal.reviewNotes, 'Confirmed after customer coordination.');
    assert.ok(statements.some((item) => item.sql.includes('booking.site_visit_proposal_reviewed')));
    assert.ok(statements.some((item) => item.sql === 'COMMIT'));
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('Admin and customer roles cannot submit a Partner site visit proposal', async () => {
  const adminRow = {
    id: '123e4567-e89b-42d3-a456-426614174001', email: 'admin@example.test', full_name: 'Test Admin',
    phone: null, company_name: null, role: 'admin', status: 'active',
    password_hash: 'not-used', created_at: new Date('2026-12-18T00:00:00.000Z'), last_login_at: null,
  };
  let connectCalls = 0;
  const pool = {
    query: async (sql: string) => sql.includes('FROM user_sessions s') ? { rows: [adminRow], rowCount: 1 } : { rows: [], rowCount: 0 },
    connect: async () => {
      connectCalls += 1;
      throw new Error('Non-provider role must not reach booking proposal mutation.');
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/workflows', createWorkflowRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');
  try {
    const origin = `http://127.0.0.1:${address.port}`;
    const response = await fetch(`${origin}/api/workflows/bookings/723e4567-e89b-42d3-a456-426614174006/site-visit-proposal`, {
      method: 'PATCH',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
        Origin: origin,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ visitDate: '2099-04-19', timeSlot: '09:00-12:00' }),
    });
    assert.equal(response.status, 403);
    assert.equal(connectCalls, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('only the assigned Partner can upload validated private site visit evidence', async () => {
  const providerUserId = '523e4567-e89b-42d3-a456-426614174014';
  const providerProfileId = '823e4567-e89b-42d3-a456-426614174015';
  const bookingId = '723e4567-e89b-42d3-a456-426614174016';
  const photoBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
  const providerRow = {
    id: providerUserId, email: 'provider@example.test', full_name: 'Test Partner',
    phone: '+919876543210', company_name: null, role: 'provider', status: 'active',
    password_hash: 'not-used', created_at: new Date('2026-12-18T00:00:00.000Z'), last_login_at: null,
  };
  const statements: Array<{ sql: string; values?: unknown[] }> = [];
  const bookingRow = {
    id: bookingId, status: 'In Progress', assigned_provider_id: providerProfileId,
    metadata: { existingFlag: 'preserve-this' },
  };
  const stored: Array<{ bookingId: string; photoId: string; contentType: string; bytes: Buffer }> = [];
  let deleted = false;
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      statements.push({ sql, values });
      if (sql.includes('SELECT id, status, assigned_provider_id, metadata')) return { rows: [bookingRow], rowCount: 1 };
      if (sql.includes('SELECT user_id FROM service_providers')) return { rows: [{ user_id: providerUserId }], rowCount: 1 };
      if (sql.includes('SELECT id FROM user_accounts')) return { rows: [{ id: providerUserId }], rowCount: 1 };
      if (sql.includes('SELECT id,display_name,user_id FROM service_providers')) {
        return { rows: [{ id: providerProfileId, display_name: 'Test Partner', user_id: providerUserId }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions')) return { rows: [providerRow], rowCount: 1 };
      if (sql.includes('INSERT INTO rate_limit_counters')) return { rows: [{ hit_count: 1 }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    },
    connect: async () => client,
  } as unknown as Pool;
  const photoStorage = {
    put: async (targetBookingId: string, photoId: string, contentType: string, bytes: Buffer) => {
      stored.push({ bookingId: targetBookingId, photoId, contentType, bytes });
    },
    get: async () => null,
    delete: async () => { deleted = true; },
  };
  const app = express();
  app.use('/api/workflows', createWorkflowRouter(pool, photoStorage));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');
  try {
    const origin = `http://127.0.0.1:${address.port}`;
    const response = await fetch(`${origin}/api/workflows/bookings/${bookingId}/site-visit-photos`, {
      method: 'POST',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
        Origin: origin,
        'Content-Type': 'image/png',
        'X-Photo-Caption': 'Site measurement',
      },
      body: new Uint8Array(photoBytes),
    });
    assert.equal(response.status, 201);
    const payload = await response.json();
    assert.equal(payload.photo.contentType, 'image/png');
    assert.equal(payload.photo.caption, 'Site measurement');
    assert.equal(payload.photo.uploadedBy, providerUserId);
    assert.equal(payload.photo.size, photoBytes.length);
    assert.equal(stored.length, 1);
    assert.equal(stored[0].bookingId, bookingId);
    assert.equal(stored[0].contentType, 'image/png');
    assert.deepEqual(stored[0].bytes, photoBytes);
    assert.equal(deleted, false);
    const update = statements.find((item) => item.sql.includes('UPDATE bookings SET metadata'));
    assert.ok(update);
    const metadata = JSON.parse(String(update.values?.[1]));
    assert.equal(metadata.existingFlag, 'preserve-this');
    assert.equal(metadata.siteVisitPhotos.length, 1);
    assert.equal(metadata.siteVisitPhotos[0].id, payload.photo.id);
    assert.ok(statements.some((item) => item.sql.includes("'booking.site_visit_photo_uploaded'")));
    assert.ok(statements.some((item) => item.sql === 'COMMIT'));
    assert.equal(statements.some((item) => item.sql.includes('UPDATE bookings SET status=')), false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('photo upload blocks an unassigned Partner before writing to private storage', async () => {
  const providerUserId = '523e4567-e89b-42d3-a456-426614174024';
  const providerRow = {
    id: providerUserId, email: 'provider@example.test', full_name: 'Other Partner',
    phone: null, company_name: null, role: 'provider', status: 'active',
    password_hash: 'not-used', created_at: new Date('2026-12-18T00:00:00.000Z'), last_login_at: null,
  };
  let storageWrites = 0;
  let connectCalls = 0;
  const client = {
    query: async (sql: string) => sql.includes('SELECT id, status, assigned_provider_id, metadata')
      ? { rows: [{ id: '723e4567-e89b-42d3-a456-426614174016', status: 'In Progress', assigned_provider_id: '823e4567-e89b-42d3-a456-426614174015', metadata: {} }], rowCount: 1 }
      : { rows: [], rowCount: 0 },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions')) return { rows: [providerRow], rowCount: 1 };
      if (sql.includes('INSERT INTO rate_limit_counters')) return { rows: [{ hit_count: 1 }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    },
    connect: async () => { connectCalls += 1; return client; },
  } as unknown as Pool;
  const photoStorage = {
    put: async () => { storageWrites += 1; },
    get: async () => null,
    delete: async () => undefined,
  };
  const app = express();
  app.use('/api/workflows', createWorkflowRouter(pool, photoStorage));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');
  try {
    const origin = `http://127.0.0.1:${address.port}`;
    const response = await fetch(`${origin}/api/workflows/bookings/723e4567-e89b-42d3-a456-426614174016/site-visit-photos`, {
      method: 'POST',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
        Origin: origin,
        'Content-Type': 'image/png',
      },
      body: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
    });
    assert.equal(response.status, 403);
    assert.equal(storageWrites, 0);
    assert.equal(connectCalls, 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('customer can read only site visit photos for their own booking through a private no-store route', async () => {
  const customerId = '523e4567-e89b-42d3-a456-426614174034';
  const bookingId = '723e4567-e89b-42d3-a456-426614174036';
  const photoId = '923e4567-e89b-42d3-a456-426614174038';
  const imageBytes = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
  const customerRow = {
    id: customerId, email: 'customer@example.test', full_name: 'Test Customer',
    phone: null, company_name: null, role: 'customer', status: 'active',
    password_hash: 'not-used', created_at: new Date('2026-12-18T00:00:00.000Z'), last_login_at: null,
  };
  const metadata = {
    siteVisitPhotos: [{
      id: photoId, contentType: 'image/jpeg', size: imageBytes.length,
      caption: 'Installed frame', uploadedAt: '2027-01-02T10:00:00.000Z', uploadedBy: '523e4567-e89b-42d3-a456-426614174044',
    }],
  };
  let reads = 0;
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions')) return { rows: [customerRow], rowCount: 1 };
      if (sql.includes('FROM bookings b')) return {
        rows: [{ id: bookingId, customer_user_id: customerId, assigned_provider_id: null, metadata, provider_owns_booking: false }],
        rowCount: 1,
      };
      return { rows: [], rowCount: 0 };
    },
  } as unknown as Pool;
  const photoStorage = {
    put: async () => undefined,
    get: async (targetBookingId: string, targetPhotoId: string) => {
      reads += 1;
      assert.equal(targetBookingId, bookingId);
      assert.equal(targetPhotoId, photoId);
      return { contentType: 'image/jpeg', bytes: imageBytes };
    },
    delete: async () => undefined,
  };
  const app = express();
  app.use('/api/workflows', createWorkflowRouter(pool, photoStorage));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/workflows/bookings/${bookingId}/site-visit-photos/${photoId}`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session` },
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'private, no-store, max-age=0');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('content-type'), 'image/jpeg');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), imageBytes);
    assert.equal(reads, 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('site visit photo reads return not found to users who do not own the booking', async () => {
  const providerId = '523e4567-e89b-42d3-a456-426614174054';
  const providerRow = {
    id: providerId, email: 'other@example.test', full_name: 'Other Partner',
    phone: null, company_name: null, role: 'provider', status: 'active',
    password_hash: 'not-used', created_at: new Date('2026-12-18T00:00:00.000Z'), last_login_at: null,
  };
  let reads = 0;
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions')) return { rows: [providerRow], rowCount: 1 };
      if (sql.includes('FROM bookings b')) return {
        rows: [{
          id: '723e4567-e89b-42d3-a456-426614174056',
          customer_user_id: '523e4567-e89b-42d3-a456-426614174064',
          assigned_provider_id: '823e4567-e89b-42d3-a456-426614174065',
          metadata: { siteVisitPhotos: [{ id: '923e4567-e89b-42d3-a456-426614174066', contentType: 'image/png', size: 10 }] },
          provider_owns_booking: false,
        }],
        rowCount: 1,
      };
      return { rows: [], rowCount: 0 };
    },
  } as unknown as Pool;
  const photoStorage = {
    put: async () => undefined,
    get: async () => { reads += 1; return null; },
    delete: async () => undefined,
  };
  const app = express();
  app.use('/api/workflows', createWorkflowRouter(pool, photoStorage));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/workflows/bookings/723e4567-e89b-42d3-a456-426614174056/site-visit-photos/923e4567-e89b-42d3-a456-426614174066`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session` },
    });
    assert.equal(response.status, 404);
    assert.equal(reads, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('assigned active Partner and Admin can read private site visit photo evidence', async () => {
  const providerId = '523e4567-e89b-42d3-a456-426614174074';
  const adminId = '523e4567-e89b-42d3-a456-426614174075';
  const customerId = '523e4567-e89b-42d3-a456-426614174076';
  const bookingId = '723e4567-e89b-42d3-a456-426614174077';
  const photoId = '923e4567-e89b-42d3-a456-426614174078';
  const providerProfileId = '823e4567-e89b-42d3-a456-426614174079';
  const imageBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00]);
  const metadata = {
    siteVisitPhotos: [{
      id: photoId, contentType: 'image/png', size: imageBytes.length,
      caption: 'Approved site visit evidence', uploadedAt: '2027-01-02T10:00:00.000Z', uploadedBy: providerId,
    }],
  };
  let currentUser = {
    id: providerId, email: 'partner@example.test', full_name: 'Assigned Partner',
    phone: null, company_name: null, role: 'provider', status: 'active',
    password_hash: 'not-used', created_at: new Date('2026-12-18T00:00:00.000Z'), last_login_at: null,
  };
  let providerOwnsBooking = true;
  let reads = 0;
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions')) return { rows: [currentUser], rowCount: 1 };
      if (sql.includes('FROM bookings b')) return {
        rows: [{
          id: bookingId, customer_user_id: customerId, assigned_provider_id: providerProfileId,
          metadata, provider_owns_booking: providerOwnsBooking,
        }],
        rowCount: 1,
      };
      return { rows: [], rowCount: 0 };
    },
  } as unknown as Pool;
  const photoStorage = {
    put: async () => undefined,
    get: async (targetBookingId: string, targetPhotoId: string) => {
      reads += 1;
      assert.equal(targetBookingId, bookingId);
      assert.equal(targetPhotoId, photoId);
      return { contentType: 'image/png', bytes: imageBytes };
    },
    delete: async () => undefined,
  };
  const app = express();
  app.use('/api/workflows', createWorkflowRouter(pool, photoStorage));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start workflow test server');
  try {
    const url = `http://127.0.0.1:${address.port}/api/workflows/bookings/${bookingId}/site-visit-photos/${photoId}`;
    for (const scenario of [
      {
        user: {
          id: providerId, email: 'partner@example.test', full_name: 'Assigned Partner',
          phone: null, company_name: null, role: 'provider', status: 'active',
          password_hash: 'not-used', created_at: new Date('2026-12-18T00:00:00.000Z'), last_login_at: null,
        },
        ownsBooking: true,
        label: 'assigned active Partner',
      },
      {
        user: {
          id: adminId, email: 'admin@example.test', full_name: 'Admin User',
          phone: null, company_name: null, role: 'admin', status: 'active',
          password_hash: 'not-used', created_at: new Date('2026-12-18T00:00:00.000Z'), last_login_at: null,
        },
        ownsBooking: false,
        label: 'Admin',
      },
    ]) {
      currentUser = scenario.user;
      providerOwnsBooking = scenario.ownsBooking;
      const response = await fetch(url, {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session` },
      });
      assert.equal(response.status, 200, `${scenario.label} should be allowed to read the booking evidence`);
      assert.equal(response.headers.get('cache-control'), 'private, no-store, max-age=0');
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(response.headers.get('content-type'), 'image/png');
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), imageBytes);
    }
    assert.equal(reads, 2, 'storage is read only after each authorized role passes the booking access check');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
