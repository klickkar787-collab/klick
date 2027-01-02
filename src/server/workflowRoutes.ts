import { randomUUID } from 'node:crypto';
import express, { Router, Request, Response } from 'express';
import type { Pool, PoolClient } from 'pg';
import { requireAuthenticated } from './authRoutes.ts';
import { isValidDateOnly } from '../utils/dateOnly.ts';
import { GST_STATE_CODES, isValidGstPlaceOfSupply } from '../utils/gstStateCodes.ts';
import { OFFICIAL_COMPANY_DETAILS } from '../data/companyDetails.ts';
import { validatePersistedAppSettings } from './settingsValidation.ts';
import { exceedsOutstandingBalance, isFullyPaid } from '../utils/money.ts';
import { createLeadBudgetMetadata } from '../utils/leadConversion.ts';
import { isValidProviderQuotationAmount, MAX_PROVIDER_QUOTATION_AMOUNT } from '../utils/quotationLimits.ts';
import { canManuallySetInvoiceStatus } from '../utils/invoicePaymentStatus.ts';
import { isSharedRateLimited } from './sharedRateLimit.ts';
import {
  PROFILE_AVATAR_CONTENT_TYPES,
  SITE_VISIT_PHOTO_MAX_BYTES,
  SITE_VISIT_PHOTO_MAX_COUNT,
  siteVisitPhotoStorage,
  type SiteVisitPhotoStorage,
} from './profileAvatarStorage.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SITE_VISIT_PHOTO_MAX_CAPTION = 240;
const PAYMENT_MODES = ['UPI', 'NEFT', 'RTGS', 'IMPS', 'Bank Transfer', 'Demand Draft (DD)', 'Cash on Site', 'Bank Transfer (NEFT/RTGS)'];

/** Serialize booking-level paid/billed totals across payments on different invoices. */
export async function lockBookingForPaymentReconciliation(client: PoolClient, bookingId: string): Promise<void> {
  await client.query('SELECT id FROM bookings WHERE id=$1 FOR UPDATE', [bookingId]);
}

/** Resolve the Cash on Site policy from the admin settings row, using the shipped policy only before an admin saves settings. */
export function resolveCashOnSitePolicy(persistedSettings: unknown | undefined): { enabled: boolean; maxAmount: number } | null {
  const settings = persistedSettings === undefined
    ? OFFICIAL_COMPANY_DETAILS
    : validatePersistedAppSettings(persistedSettings);
  if (!settings) return null;
  return {
    enabled: settings.paymentTerms.allowCashOnSite,
    maxAmount: settings.paymentTerms.cashOnSiteMaxLimit,
  };
}

/** Compare cash totals in integer paise so decimal rounding cannot bypass the configured job limit. */
export function exceedsCashOnSiteJobLimit(paymentAmount: number, alreadyCollected: number, maxAmount: number): boolean {
  if (![paymentAmount, alreadyCollected, maxAmount].every(Number.isFinite)
    || paymentAmount <= 0 || alreadyCollected < 0 || maxAmount < 0) return true;
  const paymentPaise = Math.round(paymentAmount * 100);
  const collectedPaise = Math.round(alreadyCollected * 100);
  const limitPaise = Math.round(maxAmount * 100);
  return paymentPaise <= 0 || paymentPaise + collectedPaise > limitPaise;
}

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
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}
function amount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100000000
    ? Math.round((value + Number.EPSILON) * 100) / 100 : null;
}
function dateOnly(value: unknown): string | null {
  return isValidDateOnly(value) ? value : null;
}
const SITE_VISIT_TIME_SLOTS = ['09:00-12:00', '12:00-15:00', '15:00-18:00', '18:00-20:00'] as const;

function currentIndiaDateOnly(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value || '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function parseBookingSiteVisitProposalInput(value: unknown): {
  visitDate: string; timeSlot: string; notes: string;
} | null {
  if (!record(value)) return null;
  const visitDate = dateOnly(value.visitDate);
  const timeSlot = typeof value.timeSlot === 'string' ? value.timeSlot : '';
  const notes = value.notes === undefined ? '' : value.notes;
  if (!visitDate || visitDate < currentIndiaDateOnly()
    || !SITE_VISIT_TIME_SLOTS.includes(timeSlot as typeof SITE_VISIT_TIME_SLOTS[number])
    || typeof notes !== 'string' || notes.length > 800) return null;
  return { visitDate, timeSlot, notes: notes.trim() };
}

export function parseBookingSiteVisitReviewInput(value: unknown): {
  decision: 'confirmed' | 'declined'; notes: string;
} | null {
  if (!record(value) || (value.decision !== 'confirmed' && value.decision !== 'declined')) return null;
  const notes = value.notes === undefined ? '' : value.notes;
  if (typeof notes !== 'string' || notes.length > 500) return null;
  return { decision: value.decision, notes: notes.trim() };
}

export function parseBookingStatusInput(value: unknown): { status: string; notes?: string; progress?: number } | null {
  if (!record(value)) return null;
  const allowed = ['Requested','Pending','Under Review','Quote Sent','Accepted','Scheduled','In Progress','Completed','Cancelled','Rejected','Awaiting Information'];
  if (typeof value.status !== 'string' || !allowed.includes(value.status)) return null;
  if (value.notes !== undefined && (typeof value.notes !== 'string' || value.notes.length > 2000)) return null;
  const progress = value.progress === undefined ? undefined : amount(value.progress);
  if (value.progress !== undefined && (progress === null || progress === undefined || progress > 100)) return null;
  return {
    status: value.status === 'Requested' ? 'Pending' : value.status,
    ...(value.notes !== undefined ? { notes: value.notes.trim() } : {}),
    ...(progress !== undefined && progress !== null ? { progress } : {}),
  };
}

/** Completed bookings always report full progress, including direct API updates. */
export function resolveBookingProgress(status: string, progress?: number): number | undefined {
  return status === 'Completed' ? 100 : progress;
}

export function parseLeadConversionInput(value: unknown): { serviceName: string; serviceCategory: string } | null {
  if (!record(value) || typeof value.serviceName !== 'string' || value.serviceName.length > 180
    || typeof value.serviceCategory !== 'string' || value.serviceCategory.length > 100) return null;
  const serviceName = text(value.serviceName, 180);
  const serviceCategory = text(value.serviceCategory, 100);
  return serviceName && serviceCategory ? { serviceName, serviceCategory } : null;
}

type QuoteItemInput = { description: string; hsnSac: string; quantity: number; unit: string; unitPrice: number; type: string };
export function parseQuoteInput(value: unknown) {
  if (!record(value) || !UUID.test(String(value.bookingId || ''))) return null;
  const validUntil = dateOnly(value.validUntil);
  const serviceCategory = text(value.serviceCategory, 120);
  const placeOfSupply = text(value.placeOfSupply, 120);
  const gstRate = amount(value.gstRate);
  const discount = amount(value.discount ?? 0);
  if (!validUntil || validUntil < new Date().toISOString().slice(0, 10)
    || !serviceCategory || !isValidGstPlaceOfSupply(placeOfSupply) || gstRate === null || gstRate > 28 || discount === null
    || !Array.isArray(value.items) || value.items.length < 1 || value.items.length > 100
    || !Array.isArray(value.terms) || value.terms.length > 40
    || !value.terms.every((v: unknown) => typeof v === 'string' && v.length <= 1000)) return null;
  const items: QuoteItemInput[] = [];
  for (const raw of value.items) {
    if (!record(raw)) return null;
    const description = text(raw.description, 500);
    const hsnSac = text(raw.hsnSac, 40);
    const unit = text(raw.unit, 40);
    const quantity = amount(raw.quantity);
    const unitPrice = amount(raw.unitPrice);
    if (!description || !unit || quantity === null || quantity <= 0 || unitPrice === null || !isValidProviderQuotationAmount(unitPrice)
      || !['material', 'labour', 'equipment'].includes(String(raw.type))) return null;
    items.push({ description, hsnSac, quantity, unit, unitPrice, type: String(raw.type) });
  }
  // Use the same per-line rounding and proportional discount allocation as invoice creation.
  // This keeps the approved quotation total reconcilable with the invoice generated from it.
  const lineBases = items.map((item) => Math.round(item.quantity * item.unitPrice * 100) / 100);
  if (lineBases.some((lineBase) => !isValidProviderQuotationAmount(lineBase))) return null;
  const subtotal = Math.round(lineBases.reduce((sum, lineBase) => sum + lineBase, 0) * 100) / 100;
  if (!Number.isFinite(subtotal) || subtotal <= 0 || subtotal > MAX_PROVIDER_QUOTATION_AMOUNT || discount > subtotal) return null;
  const gstType = placeOfSupply.slice(0, 2) === '09' ? 'CGST_SGST' : 'IGST';
  let discountAllocated = 0;
  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;
  for (let index = 0; index < lineBases.length; index++) {
    const lineBase = lineBases[index];
    const share = index === lineBases.length - 1
      ? Math.round((discount - discountAllocated) * 100) / 100
      : Math.round((discount * lineBase / subtotal) * 100) / 100;
    discountAllocated += share;
    const taxableValue = Math.max(0, Math.round((lineBase - share) * 100) / 100);
    const tax = Math.round(taxableValue * gstRate) / 100;
    if (gstType === 'CGST_SGST') {
      const lineCgst = Math.round(tax / 2 * 100) / 100;
      cgstAmount += lineCgst;
      sgstAmount += Math.round((tax - lineCgst) * 100) / 100;
    } else {
      igstAmount += tax;
    }
  }
  cgstAmount = Math.round(cgstAmount * 100) / 100;
  sgstAmount = Math.round(sgstAmount * 100) / 100;
  igstAmount = Math.round(igstAmount * 100) / 100;
  const taxTotal = cgstAmount + sgstAmount + igstAmount;
  const grandTotal = Math.round((subtotal - discount + taxTotal) * 100) / 100;
  if (!isValidProviderQuotationAmount(grandTotal)) return null;
  const status = value.status === 'Sent' ? 'Sent' : 'Draft';
  return {
    bookingId: String(value.bookingId), validUntil, serviceCategory, placeOfSupply, gstRate, discount,
    gstType, items, subtotal, cgstAmount, sgstAmount, igstAmount,
    grandTotal,
    terms: (value.terms as string[]).map((v) => v.trim()).filter(Boolean),
    providerNotes: text(value.providerNotes, 2000), status,
  };
}

function finiteDatabaseNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function hasValidQuotationApprovalTotal(value: unknown): boolean {
  const parsedTotal = finiteDatabaseNumber(value);
  return parsedTotal !== null && isValidProviderQuotationAmount(parsedTotal);
}

export function hasValidQuotationInvoiceTotals(
  approvedTotal: unknown,
  approvedTax: unknown,
  computedTotal: number,
  subtotal: number,
  discount: number,
): boolean {
  const parsedApprovedTotal = finiteDatabaseNumber(approvedTotal);
  const parsedApprovedTax = finiteDatabaseNumber(approvedTax);
  if (parsedApprovedTotal === null || !isValidProviderQuotationAmount(parsedApprovedTotal)
    || parsedApprovedTax === null || parsedApprovedTax < 0 || parsedApprovedTax > MAX_PROVIDER_QUOTATION_AMOUNT
    || !isValidProviderQuotationAmount(computedTotal)
    || !isValidProviderQuotationAmount(subtotal)
    || !Number.isFinite(discount) || discount < 0 || discount > subtotal) return false;
  const computedTax = Math.round((computedTotal - (subtotal - discount)) * 100) / 100;
  return computedTax >= 0 && Math.abs(parsedApprovedTotal - computedTotal) <= 0.02
    && Math.abs(parsedApprovedTax - computedTax) <= 0.02;
}

export function hasValidInvoiceAggregateTotals(subtotal: number, taxAmount: number, grandTotal: number): boolean {
  return [subtotal, taxAmount, grandTotal].every(Number.isFinite)
    && subtotal > 0 && taxAmount >= 0 && grandTotal > 0
    && subtotal <= MAX_PROVIDER_QUOTATION_AMOUNT
    && taxAmount <= MAX_PROVIDER_QUOTATION_AMOUNT
    && grandTotal <= MAX_PROVIDER_QUOTATION_AMOUNT
    && Math.abs(subtotal + taxAmount - grandTotal) <= 0.02;
}

export function hasValidQuotationInvoiceItems(items: unknown, storedSubtotal: unknown): boolean {
  const parsedStoredSubtotal = finiteDatabaseNumber(storedSubtotal);
  if (!Array.isArray(items) || items.length < 1 || items.length > 100
    || parsedStoredSubtotal === null || !isValidProviderQuotationAmount(parsedStoredSubtotal)) return false;
  const lineBases: number[] = [];
  for (const item of items) {
    if (!record(item) || !text(item.description, 500) || !text(item.unit, 40)) return false;
    const quantity = amount(item.quantity);
    const unitPrice = amount(item.unitPrice);
    if (quantity === null || quantity <= 0 || unitPrice === null || !isValidProviderQuotationAmount(unitPrice)) return false;
    const lineBase = Math.round(quantity * unitPrice * 100) / 100;
    if (!isValidProviderQuotationAmount(lineBase)) return false;
    lineBases.push(lineBase);
  }
  const computedSubtotal = Math.round(lineBases.reduce((sum, lineBase) => sum + lineBase, 0) * 100) / 100;
  return isValidProviderQuotationAmount(computedSubtotal)
    && Math.abs(computedSubtotal - parsedStoredSubtotal) <= 0.01;
}

export function hasMatchingGstTypeForPlaceOfSupply(gstType: unknown, placeOfSupply: unknown): boolean {
  if (typeof gstType !== 'string' || typeof placeOfSupply !== 'string'
    || !isValidGstPlaceOfSupply(placeOfSupply)) return false;
  const expectedType = placeOfSupply.slice(0, 2) === '09' ? 'CGST_SGST' : 'IGST';
  return gstType === expectedType;
}

export function hasMatchingGstStateOfSupply(quotationPlace: unknown, invoicePlace: unknown): boolean {
  if (typeof quotationPlace !== 'string' || typeof invoicePlace !== 'string'
    || !isValidGstPlaceOfSupply(quotationPlace) || !isValidGstPlaceOfSupply(invoicePlace)) return false;
  return quotationPlace.slice(0, 2) === invoicePlace.slice(0, 2);
}

export function isValidInvoiceGstBreakdown(value: Record<string, unknown>, placeOfSupplyStateCode: string): boolean {
  const taxableValue = amount(value.taxableValue);
  const gstRate = amount(value.gstRate);
  const cgstRate = amount(value.cgstRate);
  const sgstRate = amount(value.sgstRate);
  const igstRate = amount(value.igstRate);
  const cgstAmount = amount(value.cgstAmount);
  const sgstAmount = amount(value.sgstAmount);
  const igstAmount = amount(value.igstAmount);
  if (taxableValue === null || taxableValue <= 0 || gstRate === null || gstRate > 28
    || cgstRate === null || cgstRate > 28 || sgstRate === null || sgstRate > 28
    || igstRate === null || igstRate > 28 || cgstAmount === null || sgstAmount === null || igstAmount === null) return false;

  const expectedComponentTax = (rate: number) => Math.round(taxableValue * rate) / 100;
  const close = (left: number, right: number) => Math.abs(left - right) <= 0.02;
  if (!Object.hasOwn(GST_STATE_CODES, placeOfSupplyStateCode)) return false;
  if (placeOfSupplyStateCode === '09') {
    return close(cgstRate + sgstRate, gstRate)
      && close(cgstRate, sgstRate)
      && igstAmount === 0
      && igstRate === 0
      && close(cgstAmount, expectedComponentTax(cgstRate))
      && close(sgstAmount, expectedComponentTax(sgstRate));
  }
  return close(igstRate, gstRate)
    && cgstRate === 0 && sgstRate === 0
    && cgstAmount === 0 && sgstAmount === 0
    && close(igstAmount, expectedComponentTax(igstRate));
}

export function isSamePaymentRequest(
  existing: { invoice_id: unknown; amount: unknown; payment_mode: unknown; transaction_reference: unknown },
  input: { invoiceId: string; amount: number; paymentMode: string; transactionReference: string },
): boolean {
  return existing.invoice_id === input.invoiceId
    && Number(existing.amount) === input.amount
    && existing.payment_mode === input.paymentMode
    && String(existing.transaction_reference ?? '').toLowerCase() === input.transactionReference.toLowerCase();
}

export function parsePaymentInput(value: unknown): {
  invoiceId: string; amount: number; paymentMode: string; transactionReference: string; idempotencyKey: string;
} | null {
  if (!record(value)) return null;
  // Reject oversized identifiers instead of silently truncating them into valid UUIDs.
  if (typeof value.invoiceId !== 'string' || value.invoiceId.length > 64
    || typeof value.paymentMode !== 'string' || value.paymentMode.length > 60
    || typeof value.idempotencyKey !== 'string' || value.idempotencyKey.length > 64
    || (value.transactionReference !== undefined && value.transactionReference !== null
      && (typeof value.transactionReference !== 'string' || value.transactionReference.length > 120))) return null;
  const invoiceId = text(value.invoiceId, 64);
  const paymentMode = text(value.paymentMode, 60);
  const paymentAmount = amount(value.amount);
  const transactionReference = text(value.transactionReference, 120);
  const idempotencyKey = text(value.idempotencyKey, 64);
  if (!UUID.test(invoiceId) || paymentAmount === null || paymentAmount <= 0
    || !PAYMENT_MODES.includes(paymentMode) || !UUID.test(idempotencyKey) || value.status !== 'Paid') return null;
  return { invoiceId, amount: paymentAmount, paymentMode, transactionReference, idempotencyKey };
}

async function createQuotation(client: PoolClient, input: NonNullable<ReturnType<typeof parseQuoteInput>>, actorId: string, actorRole: string) {
  const bookingResult = await client.query(
    `SELECT id, booking_number, status, customer_user_id, customer_name, customer_phone, customer_email, location, assigned_provider_id
     FROM bookings WHERE id=$1 FOR UPDATE`, [input.bookingId]);
  const booking = bookingResult.rows[0];
  if (!booking) return { kind: 'booking_not_found' as const };
  // Verify provider ownership before returning booking state or completeness details.
  if (actorRole === 'provider') {
    const assigned = await lockActiveProviderForAssignment(client, String(booking.assigned_provider_id || ''));
    if (!assigned || assigned.user_id !== actorId) return { kind: 'not_assigned' as const };
  }
  if (!canAssignProviderToBooking(booking.status)) return { kind: 'booking_terminal' as const };
  if (!booking.customer_name || !booking.customer_phone || !booking.location) return { kind: 'booking_incomplete' as const };
  const id = randomUUID();
  const quoteNumber = `KK-QT-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${randomUUID().slice(0,8).toUpperCase()}`;
  const metadata = {
    customerName: booking.customer_name, customerPhone: booking.customer_phone,
    customerEmail: booking.customer_email || '', customerAddress: booking.location,
    serviceCategory: input.serviceCategory, placeOfSupply: input.placeOfSupply,
    items: input.items, discount: input.discount,
    gstRate: input.gstRate, gstType: input.gstType, cgstAmount: input.cgstAmount,
    sgstAmount: input.sgstAmount, igstAmount: input.igstAmount,
    terms: input.terms, providerNotes: input.providerNotes,
  };
  const result = await client.query(
    `INSERT INTO quotations
      (id, quote_number, booking_id, customer_user_id, status, subtotal, tax_amount, total, notes, valid_until, created_by, metadata)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::date,$11,$12::jsonb)
     RETURNING id, quote_number, booking_id, status, subtotal, tax_amount, total, valid_until, created_at, metadata`,
    [id, quoteNumber, input.bookingId, booking.customer_user_id || null, input.status, input.subtotal, input.cgstAmount + input.sgstAmount + input.igstAmount,
      input.grandTotal, input.providerNotes, input.validUntil, actorId, JSON.stringify(metadata)]);
  for (let i = 0; i < input.items.length; i++) {
    const item = input.items[i];
    await client.query(
      `INSERT INTO quotation_items (quotation_id, description, quantity, unit_price, line_total, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [id, item.description, item.quantity, item.unitPrice, Math.round(item.quantity * item.unitPrice * 100) / 100, i]);
  }
  if (input.status === 'Sent') {
    const nextBookingStatus = bookingStatusAfterQuotationSent(booking.status);
    if (nextBookingStatus !== booking.status) {
      await client.query(`UPDATE bookings SET status=$2, updated_at=now() WHERE id=$1`, [input.bookingId, nextBookingStatus]);
    }
  }
  await client.query(
    `INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, metadata)
     VALUES ($1,'quotation.created','quotation',$2,$3::jsonb)`,
    [actorId, id, JSON.stringify({ bookingId: input.bookingId, quoteNumber, total: input.grandTotal, status: input.status })]);
  return { kind: 'created' as const, quotation: result.rows[0] };
}

export function canRejectQuotation(role: string, status: string): boolean {
  if (role === 'admin') return status === 'Draft' || status === 'Sent';
  if (role === 'customer') return status === 'Sent';
  return false;
}

export function canApproveQuotationForBooking(role: string, bookingStatus: string | null): boolean {
  if (role === 'admin') return true;
  return role === 'customer' && bookingStatus !== null && canAssignProviderToBooking(bookingStatus);
}

// A new quote must not rewind work that has already been scheduled or started.
export function bookingStatusAfterQuotationSent(status: string): string {
  if (status === 'Scheduled' || status === 'In Progress' || status === 'Awaiting Information') return status;
  return 'Quote Sent';
}

// Approval confirms the price, but it must not erase an advanced operational state.
export function bookingStatusAfterQuotationApproved(status: string): string {
  // Admin approval may complete the quotation, but must never reopen or rewind a closed booking.
  if (['Scheduled', 'In Progress', 'Awaiting Information', 'Completed', 'Cancelled', 'Rejected'].includes(status)) return status;
  return 'Accepted';
}

const PROVIDER_BOOKING_STATUSES = new Set(['Scheduled', 'In Progress', 'Completed', 'Awaiting Information']);

export function canProviderSetBookingStatus(status: string): boolean {
  return PROVIDER_BOOKING_STATUSES.has(status) || status === 'Under Review';
}

const PROVIDER_STATUS_TRANSITIONS: Record<string, Set<string>> = {
  'Under Review': new Set(['Under Review', 'Scheduled', 'Awaiting Information']),
  'Accepted': new Set(['Scheduled', 'Awaiting Information']),
  'Scheduled': new Set(['Scheduled', 'In Progress', 'Awaiting Information']),
  'In Progress': new Set(['In Progress', 'Completed', 'Awaiting Information']),
  'Awaiting Information': new Set(['Awaiting Information', 'Scheduled', 'In Progress']),
};

export function canProviderTransitionBookingStatus(currentStatus: string, nextStatus: string): boolean {
  return canProviderSetBookingStatus(nextStatus)
    && (PROVIDER_STATUS_TRANSITIONS[currentStatus]?.has(nextStatus) ?? false);
}

export async function lockActiveProviderForAssignment(client: PoolClient, providerId: string) {
  // Follow the same account -> provider lock order as admin account suspension.
  const candidate = await client.query(
    `SELECT user_id FROM service_providers WHERE id=$1 AND status='active'`,
    [providerId],
  );
  if (!candidate.rows[0]) return null;
  const userId = candidate.rows[0].user_id as string | null;
  if (userId) {
    const account = await client.query(
      `SELECT id FROM user_accounts WHERE id=$1 AND role='provider' AND status='active' FOR SHARE`,
      [userId],
    );
    if (!account.rows[0]) return null;
  }
  const provider = await client.query(
    `SELECT id,display_name,user_id FROM service_providers
     WHERE id=$1 AND status='active' AND user_id IS NOT DISTINCT FROM $2 FOR UPDATE`,
    [providerId, userId],
  );
  return provider.rows[0] ?? null;
}

export function canAssignProviderToBooking(status: string): boolean {
  return !['Completed', 'Cancelled', 'Rejected'].includes(status);
}

export async function lockPaymentIdempotencyKey(client: PoolClient, idempotencyKey: string, transactionReference = ''): Promise<void> {
  // Serialize requests sharing an idempotency key, even when they target different invoices.
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 1))', [idempotencyKey]);
  // Transaction references are compared case-insensitively; lock the normalized value
  // so simultaneous manual entries cannot record the same bank/UPI reference twice.
  if (transactionReference) {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended(lower($1), 2))', [transactionReference]);
  }
}

export async function hasPendingCashfreeCheckout(client: PoolClient, invoiceId: string): Promise<boolean> {
  const result = await client.query(
    `SELECT id FROM payment_records
     WHERE invoice_id=$1 AND payment_mode='Cashfree' AND status='Pending'
     LIMIT 1`,
    [invoiceId],
  );
  return Boolean(result.rows[0]);
}

export function createWorkflowRouter(
  pool: Pool | null,
  photoStorage: SiteVisitPhotoStorage = siteVisitPhotoStorage,
): Router {
  const router = Router();
  router.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  if (!pool) {
    router.all('*', (_req, res) => res.status(503).json({ error: 'Workflow service unavailable.' }));
    return router;
  }
  const admin = requireAuthenticated(pool, 'admin');

  router.get('/snapshot', requireAuthenticated(pool), async (_req: Request, res: Response) => {
    try {
      if (res.locals.authUser.role === 'provider') {
        const [bookings, quotations, providers] = await Promise.all([
          pool.query(`SELECT b.*, sp.display_name AS assigned_provider_name,
            COALESCE((SELECT SUM(p.amount) FROM payment_records p WHERE p.booking_id=b.id AND p.status IN ('Paid','Partially Paid')),0) AS paid_amount
            FROM bookings b JOIN service_providers sp ON sp.id=b.assigned_provider_id
            WHERE sp.user_id=$1 AND sp.status='active' ORDER BY b.created_at DESC LIMIT 300`, [res.locals.authUser.id]),
          pool.query(`SELECT q.*, COALESCE(q.metadata->'items','[]'::jsonb) AS line_items
            FROM quotations q JOIN bookings b ON b.id=q.booking_id
            JOIN service_providers sp ON sp.id=b.assigned_provider_id
            WHERE sp.user_id=$1 AND sp.status='active' ORDER BY q.created_at DESC LIMIT 300`, [res.locals.authUser.id]),
          pool.query(`SELECT id,user_id,display_name,phone,email,specialties,service_areas,status,profile
            FROM service_providers WHERE user_id=$1 AND status='active'`, [res.locals.authUser.id]),
        ]);
        return res.json({bookings:bookings.rows,quotations:quotations.rows,invoices:[],payments:[],providers:providers.rows});
      }
      if (res.locals.authUser.role === 'customer') {
        const customerId = res.locals.authUser.id;
        const [bookings, quotations, invoices, payments] = await Promise.all([
          pool.query(`SELECT b.*,
            COALESCE((SELECT SUM(p.amount) FROM payment_records p WHERE p.booking_id=b.id AND p.status IN ('Paid','Partially Paid')),0) AS paid_amount
            FROM bookings b
            WHERE b.customer_user_id=$1 ORDER BY b.created_at DESC LIMIT 300`, [customerId]),
          pool.query(`SELECT q.*, COALESCE(q.metadata->'items','[]'::jsonb) AS line_items
            FROM quotations q WHERE q.customer_user_id=$1 ORDER BY q.created_at DESC LIMIT 300`, [customerId]),
          pool.query(`SELECT i.*,
            COALESCE(i.metadata->'invoiceItems','[]'::jsonb) AS line_items,
            COALESCE((SELECT SUM(pr.amount) FROM payment_records pr
              WHERE pr.invoice_id=i.id AND pr.status IN ('Paid','Partially Paid')),0) AS paid_amount
            FROM invoices i WHERE i.customer_user_id=$1 ORDER BY i.created_at DESC LIMIT 300`, [customerId]),
          pool.query(`SELECT p.*, i.invoice_number, b.booking_number, i.total AS invoice_total,
            COALESCE((SELECT SUM(pr.amount) FROM payment_records pr
              WHERE pr.invoice_id=i.id AND pr.status IN ('Paid','Partially Paid')),0) AS invoice_paid_amount,
            COALESCE(i.metadata->>'customerName',b.customer_name,'') AS customer_name,
            COALESCE(i.metadata->>'customerPhone',b.customer_phone,'') AS customer_phone,
            COALESCE(i.metadata->>'customerEmail',b.customer_email,'') AS customer_email
            FROM payment_records p
            LEFT JOIN invoices i ON i.id=p.invoice_id
            LEFT JOIN bookings b ON b.id=p.booking_id
            WHERE i.customer_user_id=$1 OR (p.customer_user_id=$1 AND p.invoice_id IS NULL)
            ORDER BY p.created_at DESC LIMIT 300`, [customerId]),
        ]);
        return res.json({bookings:bookings.rows,quotations:quotations.rows,invoices:invoices.rows,payments:payments.rows,providers:[]});
      }
      if (res.locals.authUser.role !== 'admin') return res.status(403).json({error:'Workflow records are restricted to admins and assigned providers.'});
      const [bookings, quotations, invoices, providers, payments] = await Promise.all([
        pool.query(`SELECT b.*, sp.display_name AS assigned_provider_name, COALESCE((SELECT SUM(p.amount) FROM payment_records p
          WHERE p.booking_id=b.id AND p.status IN ('Paid','Partially Paid')),0) AS paid_amount
          FROM bookings b LEFT JOIN service_providers sp ON sp.id=b.assigned_provider_id
          ORDER BY b.created_at DESC LIMIT 500`),
        pool.query(`SELECT q.*, COALESCE(q.metadata->'items','[]'::jsonb) AS line_items
          FROM quotations q ORDER BY q.created_at DESC LIMIT 500`),
        pool.query(`SELECT i.*,
          COALESCE(i.metadata->'invoiceItems','[]'::jsonb) AS line_items,
          COALESCE((SELECT SUM(pr.amount) FROM payment_records pr
            WHERE pr.invoice_id=i.id AND pr.status IN ('Paid','Partially Paid')),0) AS paid_amount
          FROM invoices i ORDER BY i.created_at DESC LIMIT 500`),
        pool.query(`SELECT id,user_id,display_name,phone,email,specialties,service_areas,status,profile
          FROM service_providers ORDER BY display_name LIMIT 500`),
        pool.query(`SELECT p.*, i.invoice_number, b.booking_number, i.total AS invoice_total,
          COALESCE((SELECT SUM(pr.amount) FROM payment_records pr
            WHERE pr.invoice_id=i.id AND pr.status IN ('Paid','Partially Paid')),0) AS invoice_paid_amount,
          COALESCE(i.metadata->>'customerName',b.customer_name,'') AS customer_name,
          COALESCE(i.metadata->>'customerPhone',b.customer_phone,'') AS customer_phone,
          COALESCE(i.metadata->>'customerEmail',b.customer_email,'') AS customer_email
          FROM payment_records p LEFT JOIN invoices i ON i.id=p.invoice_id
          LEFT JOIN bookings b ON b.id=p.booking_id
          ORDER BY p.created_at DESC LIMIT 500`),
      ]);
      return res.json({ bookings:bookings.rows, quotations:quotations.rows, invoices:invoices.rows, payments:payments.rows, providers:providers.rows });
    } catch (error) {
      console.error('Admin workflow snapshot failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error:'Unable to load workflow records.' });
    }
  });

  router.post('/leads/:id/convert', admin, async (req: Request, res: Response) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
    if (!UUID.test(req.params.id)) return res.status(400).json({ error: 'Invalid lead ID.' });
    const input = req.body && record(req.body) ? {
      serviceName: text(req.body.serviceName, 180), serviceCategory: text(req.body.serviceCategory, 100),
    } : null;
    if (!input?.serviceName || !input.serviceCategory || input.serviceName.length > 180 || input.serviceCategory.length > 100)
      return res.status(400).json({ error: 'A configured service name and category are required.' });
    let client: PoolClient | undefined;
    try {
      client = await pool.connect(); await client.query('BEGIN');
      const leadResult = await client.query(
        `SELECT id,name,phone,email,service_required,location,budget,status,linked_booking_id
         FROM leads WHERE id=$1 FOR UPDATE`, [req.params.id]);
      const lead = leadResult.rows[0];
      if (!lead) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Lead not found.' }); }
      if (lead.status === 'Converted' || lead.linked_booking_id) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'This lead already has a booking. Open the existing booking instead.', bookingId: lead.linked_booking_id });
      }
      const name = text(lead.name,160), phone = text(lead.phone,40), location = text(lead.location,240);
      const required = text(lead.service_required,220);
      if (!name || !phone || !location || !required) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Add the lead name, phone, service requirement, and location before conversion.' });
      }
      const svc = await client.query(
        `SELECT item->>'id' AS id,item->>'name' AS name,item->>'category' AS category
         FROM site_content c CROSS JOIN LATERAL jsonb_array_elements(c.content->'services') item
         WHERE c.content_key='public_bundle' AND c.is_public=true
           AND COALESCE((item->>'published')::boolean, true) = true
           AND lower(item->>'name')=lower($1) AND lower(item->>'category')=lower($2) LIMIT 1`,
        [input.serviceName,input.serviceCategory]);
      if (!svc.rows[0]) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'The selected service is not configured in the database. Save the Services CMS before converting this lead.' }); }
      const bookingId = randomUUID();
      const bookingNumber = `KK-BKG-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${randomUUID().slice(0,8).toUpperCase()}`;
      const metadata = { leadId:lead.id, serviceCategory:input.serviceCategory, serviceId:svc.rows[0].id,
        ...createLeadBudgetMetadata(lead.budget), budgetIsIndicative:true, urgency:'Standard' };
      const booking = await client.query(
        `INSERT INTO bookings (id,booking_number,service_name,status,location,customer_name,customer_email,
          customer_phone,description,payment_status,source,metadata)
         VALUES ($1,$2,$3,'Pending',$4,$5,$6,$7,$8,'Pending','lead_conversion',$9::jsonb)
         RETURNING id,booking_number,service_name,status,location,customer_name,customer_email,customer_phone,
           description,price,payment_status,source,metadata,created_at,updated_at`,
        [bookingId,bookingNumber,svc.rows[0].name,location,name,lead.email || null,phone,
          `Converted from lead ${lead.id}. Service requirement: ${required}.`,JSON.stringify(metadata)]);
      await client.query(`UPDATE leads SET status='Converted',linked_booking_id=$2,updated_at=now() WHERE id=$1`,[lead.id,bookingId]);
      await client.query(
        `INSERT INTO audit_log (actor_user_id,action,entity_type,entity_id,metadata)
         VALUES ($1,'lead.converted_to_booking','lead',$2,$3::jsonb)`,
        [res.locals.authUser.id,lead.id,JSON.stringify({bookingId,bookingNumber,serviceId:svc.rows[0].id})]);
      await client.query('COMMIT');
      return res.status(201).json({ booking:booking.rows[0] });
    } catch (error) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      console.error('Lead conversion failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to convert lead into a booking. Please retry.' });
    } finally { client?.release(); }
  });

  router.patch('/bookings/:id/assign-provider', admin, async (req: Request, res: Response) => {
    if (!sameOrigin(req)) return res.status(403).json({error:'Request origin could not be verified.'});
    if (!UUID.test(req.params.id)) return res.status(400).json({error:'Invalid booking ID.'});
    const providerId = req.body?.providerId === null || req.body?.providerId === '' ? null : text(req.body?.providerId,64);
    if (providerId && !UUID.test(providerId)) return res.status(400).json({error:'Invalid provider ID.'});
    let client:PoolClient|undefined;
    try {
      client=await pool.connect(); await client.query('BEGIN');
      const booking=await client.query(`SELECT id,status,metadata FROM bookings WHERE id=$1 FOR UPDATE`,[req.params.id]);
      if(!booking.rows[0]){await client.query('ROLLBACK');return res.status(404).json({error:'Booking not found.'});}
      if(!canAssignProviderToBooking(booking.rows[0].status)){
        await client.query('ROLLBACK');return res.status(409).json({error:'Providers cannot be assigned to completed, cancelled or rejected bookings.'});
      }
      let provider: any = null;
      if(providerId){
        provider=await lockActiveProviderForAssignment(client,providerId);
        if(!provider){await client.query('ROLLBACK');return res.status(404).json({error:'Active provider not found.'});}
      }
      const nextStatus=provider && booking.rows[0].status==='Pending' ? 'Under Review' : booking.rows[0].status;
      const metadata=record(booking.rows[0].metadata)?booking.rows[0].metadata:{};
      const statusNotes=provider ? `Provider ${provider.display_name} assigned to this booking.` : 'Provider assignment cleared.';
      await client.query(`UPDATE bookings SET assigned_provider_id=$2,status=$3,metadata=$4::jsonb,updated_at=now() WHERE id=$1`,
        [req.params.id,provider?.id || null,nextStatus,JSON.stringify({...metadata,statusNotes})]);
      await client.query(`INSERT INTO audit_log (actor_user_id,action,entity_type,entity_id,metadata)
        VALUES ($1,'booking.provider_assigned','booking',$2,$3::jsonb)`,
        [res.locals.authUser.id,req.params.id,JSON.stringify({providerId:provider?.id || null,providerName:provider?.display_name || null})]);
      await client.query('COMMIT');
      return res.json({success:true,bookingId:req.params.id,providerId:provider?.id || null,
        providerName:provider?.display_name || null,status:nextStatus==='Pending'?'Requested':nextStatus,statusNotes});
    }catch(error){
      if(client)await client.query('ROLLBACK').catch(()=>undefined);
      console.error('Provider assignment failed:',error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({error:'Unable to assign provider.'});
    }finally{client?.release();}
  });

  router.post('/bookings/:id/site-visit-photos',
    (req: Request, res: Response, next) => {
      if (!sameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
      if (!UUID.test(req.params.id)) return res.status(400).json({ error: 'Invalid booking ID.' });
      return next();
    },
    requireAuthenticated(pool, 'provider'),
    async (req: Request, res: Response, next) => {
      const contentType = (req.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!PROFILE_AVATAR_CONTENT_TYPES.has(contentType)) {
        return res.status(415).json({ error: 'Choose a JPG, PNG, or WebP image.' });
      }
      const encodedCaption = req.get('x-photo-caption') || '';
      let caption = '';
      try {
        caption = decodeURIComponent(encodedCaption);
      } catch {
        return res.status(400).json({ error: 'Photo caption encoding is invalid.' });
      }
      if (caption.length > SITE_VISIT_PHOTO_MAX_CAPTION) {
        return res.status(400).json({ error: 'Photo captions must be 240 characters or fewer.' });
      }
      if (await isSharedRateLimited(pool, req, 'workflows:site-visit-photo-upload', 60 * 60 * 1000, 20)) {
        return res.status(429).json({ error: 'Too many site photos uploaded. Please try again later.' });
      }
      res.locals.siteVisitPhotoContentType = contentType;
      res.locals.siteVisitPhotoCaption = caption.trim();
      return express.raw({ type: () => true, limit: SITE_VISIT_PHOTO_MAX_BYTES })(req, res, next);
    },
    async (req: Request, res: Response) => {
      const user = res.locals.authUser;
      const contentType = String(res.locals.siteVisitPhotoContentType || '');
      const caption = String(res.locals.siteVisitPhotoCaption || '');
      const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (!bytes.length) return res.status(400).json({ error: 'Choose a photo to upload.' });
      if (bytes.length > SITE_VISIT_PHOTO_MAX_BYTES) {
        return res.status(413).json({ error: 'Site visit photos must be 5 MB or smaller.' });
      }
      const isJpeg = contentType === 'image/jpeg'
        && bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
      const isPng = contentType === 'image/png'
        && bytes.length >= 8
        && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      const isWebp = contentType === 'image/webp'
        && bytes.length >= 12
        && bytes.toString('ascii', 0, 4) === 'RIFF'
        && bytes.toString('ascii', 8, 12) === 'WEBP';
      if (!isJpeg && !isPng && !isWebp) {
        return res.status(400).json({ error: 'The selected file does not match a supported image format.' });
      }

      const bookingId = req.params.id;
      const photoId = randomUUID();
      let client: PoolClient | undefined;
      let storedObject = false;
      let transactionOpen = false;
      try {
        client = await pool.connect();
        await client.query('BEGIN');
        transactionOpen = true;
        const result = await client.query(
          `SELECT id, status, assigned_provider_id, metadata
           FROM bookings WHERE id = $1 FOR UPDATE`,
          [bookingId],
        );
        const booking = result.rows[0];
        if (!booking) {
          await client.query('ROLLBACK');
          transactionOpen = false;
          return res.status(404).json({ error: 'Booking not found.' });
        }
        if (['Cancelled', 'Rejected'].includes(String(booking.status))) {
          await client.query('ROLLBACK');
          transactionOpen = false;
          return res.status(409).json({ error: 'Photos cannot be added to a cancelled or rejected booking.' });
        }
        const assigned = booking.assigned_provider_id
          ? await lockActiveProviderForAssignment(client, booking.assigned_provider_id)
          : null;
        if (!assigned || assigned.user_id !== user.id) {
          await client.query('ROLLBACK');
          transactionOpen = false;
          return res.status(403).json({ error: 'This booking is not assigned to your active Partner account.' });
        }
        const metadata = record(booking.metadata) ? booking.metadata : {};
        const existingPhotos = Array.isArray(metadata.siteVisitPhotos)
          ? metadata.siteVisitPhotos.filter((item: unknown) => record(item) && UUID.test(String(item.id || '')))
          : [];
        if (existingPhotos.length >= SITE_VISIT_PHOTO_MAX_COUNT) {
          await client.query('ROLLBACK');
          transactionOpen = false;
          return res.status(409).json({ error: `A booking can have at most ${SITE_VISIT_PHOTO_MAX_COUNT} site visit photos.` });
        }

        const photo = {
          id: photoId,
          contentType,
          size: bytes.length,
          caption,
          uploadedAt: new Date().toISOString(),
          uploadedBy: user.id,
        };
        await photoStorage.put(bookingId, photoId, contentType, bytes);
        storedObject = true;
        await client.query(
          `UPDATE bookings SET metadata = $2::jsonb, updated_at = now() WHERE id = $1`,
          [bookingId, JSON.stringify({ ...metadata, siteVisitPhotos: [...existingPhotos, photo] })],
        );
        await client.query(
          `INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, metadata)
           VALUES ($1, 'booking.site_visit_photo_uploaded', 'booking', $2, $3::jsonb)`,
          [user.id, bookingId, JSON.stringify({ photoId, contentType, size: bytes.length })],
        );
        await client.query('COMMIT');
        transactionOpen = false;
        return res.status(201).json({ success: true, bookingId, photo });
      } catch (error) {
        if (transactionOpen && client) await client.query('ROLLBACK').catch(() => undefined);
        if (storedObject) {
          await photoStorage.delete(bookingId, photoId).catch((cleanupError) => {
            console.error('Site visit photo cleanup failed:', cleanupError instanceof Error ? cleanupError.name : 'UnknownError');
          });
        }
        console.error('Site visit photo upload failed:', error instanceof Error ? error.name : 'UnknownError');
        return res.status(503).json({ error: 'Unable to save the site visit photo.' });
      } finally {
        client?.release();
      }
    },
  );

  router.get('/bookings/:id/site-visit-photos/:photoId', requireAuthenticated(pool), async (req: Request, res: Response) => {
    if (!UUID.test(req.params.id) || !UUID.test(req.params.photoId)) {
      return res.status(400).json({ error: 'Invalid booking or photo ID.' });
    }
    try {
      const user = res.locals.authUser;
      const result = await pool.query(
        `SELECT b.id, b.customer_user_id, b.assigned_provider_id, b.metadata,
           EXISTS (
             SELECT 1 FROM service_providers sp
             WHERE sp.id = b.assigned_provider_id
               AND sp.user_id = $2
               AND sp.status = 'active'
           ) AS provider_owns_booking
         FROM bookings b
         WHERE b.id = $1
         LIMIT 1`,
        [req.params.id, user.id],
      );
      const booking = result.rows[0];
      if (!booking) return res.status(404).json({ error: 'Site photo not found.' });
      const allowed = user.role === 'admin'
        || (user.role === 'provider' && booking.provider_owns_booking === true)
        || (user.role === 'customer' && booking.customer_user_id === user.id);
      if (!allowed) return res.status(404).json({ error: 'Site photo not found.' });

      const metadata = record(booking.metadata) ? booking.metadata : {};
      const photos = Array.isArray(metadata.siteVisitPhotos) ? metadata.siteVisitPhotos : [];
      const photo = photos.find((item: unknown) => record(item) && item.id === req.params.photoId);
      if (!record(photo) || !PROFILE_AVATAR_CONTENT_TYPES.has(String(photo.contentType))) {
        return res.status(404).json({ error: 'Site photo not found.' });
      }
      const stored = await photoStorage.get(req.params.id, req.params.photoId);
      if (!stored || stored.contentType !== photo.contentType || stored.bytes.length > SITE_VISIT_PHOTO_MAX_BYTES) {
        return res.status(404).json({ error: 'Site photo not found.' });
      }
      res.setHeader('Content-Type', stored.contentType);
      res.setHeader('Content-Length', String(stored.bytes.length));
      res.setHeader('Content-Disposition', 'inline; filename="site-visit-photo"');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      return res.status(200).send(stored.bytes);
    } catch (error) {
      console.error('Site visit photo read failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Site visit photo is temporarily unavailable.' });
    }
  });

  router.patch('/bookings/:id/site-visit-proposal', requireAuthenticated(pool), async (req: Request, res: Response) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
    if (!UUID.test(req.params.id)) return res.status(400).json({ error: 'Invalid booking ID.' });
    if (res.locals.authUser.role !== 'provider') {
      return res.status(403).json({ error: 'Only the assigned KlickKar Partner can propose a site visit.' });
    }
    const input = parseBookingSiteVisitProposalInput(req.body);
    if (!input) return res.status(400).json({ error: 'Choose a valid future date, available time window and notes up to 800 characters.' });

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const result = await client.query(
        `SELECT id, status, assigned_provider_id, metadata
         FROM bookings WHERE id = $1 FOR UPDATE`,
        [req.params.id],
      );
      const booking = result.rows[0];
      if (!booking) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Booking not found.' });
      }
      if (['Completed', 'Cancelled', 'Rejected'].includes(String(booking.status))) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'Closed bookings cannot receive a new site visit proposal.' });
      }
      const assigned = booking.assigned_provider_id
        ? await lockActiveProviderForAssignment(client, booking.assigned_provider_id)
        : null;
      if (!assigned || assigned.user_id !== res.locals.authUser.id) {
        await client.query('ROLLBACK');
        return res.status(403).json({ error: 'This booking is not assigned to your active Partner account.' });
      }

      const metadata = record(booking.metadata) ? booking.metadata : {};
      const previousProposal = record(metadata.partnerSiteVisitProposal) ? metadata.partnerSiteVisitProposal : {};
      if (previousProposal.status === 'confirmed') {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'A site visit is already confirmed. Ask Admin to review any change.' });
      }
      const proposal = {
        ...input,
        status: 'pending',
        requestedAt: new Date().toISOString(),
        requestedBy: res.locals.authUser.id,
      };
      await client.query(
        `UPDATE bookings SET metadata = $2::jsonb, updated_at = now() WHERE id = $1`,
        [req.params.id, JSON.stringify({ ...metadata, partnerSiteVisitProposal: proposal })],
      );
      await client.query(
        `INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, metadata)
         VALUES ($1, 'booking.site_visit_proposed', 'booking', $2, $3::jsonb)`,
        [res.locals.authUser.id, req.params.id, JSON.stringify(input)],
      );
      await client.query('COMMIT');
      return res.status(200).json({ success: true, bookingId: req.params.id, proposal });
    } catch (error) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      console.error('Site visit proposal failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to submit the site visit proposal.' });
    } finally {
      client?.release();
    }
  });

  router.patch('/bookings/:id/site-visit-proposal/review', admin, async (req: Request, res: Response) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
    if (!UUID.test(req.params.id)) return res.status(400).json({ error: 'Invalid booking ID.' });
    const input = parseBookingSiteVisitReviewInput(req.body);
    if (!input) return res.status(400).json({ error: 'Choose Confirm or Decline and provide notes up to 500 characters.' });

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const result = await client.query(
        `SELECT id, status, metadata FROM bookings WHERE id = $1 FOR UPDATE`,
        [req.params.id],
      );
      const booking = result.rows[0];
      if (!booking) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Booking not found.' });
      }
      const metadata = record(booking.metadata) ? booking.metadata : {};
      const currentProposal = record(metadata.partnerSiteVisitProposal) ? metadata.partnerSiteVisitProposal : null;
      if (!currentProposal || currentProposal.status !== 'pending') {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'There is no pending Partner site visit proposal to review.' });
      }
      const proposal = {
        ...currentProposal,
        status: input.decision,
        reviewedAt: new Date().toISOString(),
        reviewedBy: res.locals.authUser.id,
        reviewNotes: input.notes,
      };
      await client.query(
        `UPDATE bookings SET metadata = $2::jsonb, updated_at = now() WHERE id = $1`,
        [req.params.id, JSON.stringify({ ...metadata, partnerSiteVisitProposal: proposal })],
      );
      await client.query(
        `INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, metadata)
         VALUES ($1, 'booking.site_visit_proposal_reviewed', 'booking', $2, $3::jsonb)`,
        [res.locals.authUser.id, req.params.id, JSON.stringify(input)],
      );
      await client.query('COMMIT');
      return res.json({ success: true, bookingId: req.params.id, proposal });
    } catch (error) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      console.error('Site visit proposal review failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to review the site visit proposal.' });
    } finally {
      client?.release();
    }
  });

  router.patch('/bookings/:id/status', requireAuthenticated(pool), async (req: Request, res: Response) => {
    if (!sameOrigin(req)) return res.status(403).json({error:'Request origin could not be verified.'});
    if (!UUID.test(req.params.id)) return res.status(400).json({error:'Invalid booking ID.'});
    const input = parseBookingStatusInput(req.body);
    if (!input) return res.status(400).json({error:'Invalid booking status, notes or progress value.'});
    const { status, notes, progress } = input;
    const effectiveProgress = resolveBookingProgress(status, progress);
    if (res.locals.authUser.role !== 'admin' && res.locals.authUser.role !== 'provider') {
      return res.status(403).json({error:'Only admins or assigned providers can update booking status.'});
    }
    if (res.locals.authUser.role === 'provider' && !canProviderSetBookingStatus(status)) {
      return res.status(403).json({error:'Providers can only update operational booking stages.'});
    }
    let client:PoolClient|undefined;
    try {
      client=await pool.connect(); await client.query('BEGIN');
      const result=await client.query(`SELECT id,status,assigned_provider_id,metadata FROM bookings WHERE id=$1 FOR UPDATE`,[req.params.id]);
      const booking=result.rows[0];
      if(!booking){await client.query('ROLLBACK');return res.status(404).json({error:'Booking not found.'});}
      if(res.locals.authUser.role==='provider'){
        const assigned=booking.assigned_provider_id
          ? await lockActiveProviderForAssignment(client,booking.assigned_provider_id)
          : null;
        if(!assigned || assigned.user_id !== res.locals.authUser.id){
          await client.query('ROLLBACK');
          return res.status(403).json({error:'This booking is not assigned to your active provider account.'});
        }
        // Check transition validity only after ownership to avoid exposing another provider's booking state.
        if(!canProviderTransitionBookingStatus(booking.status,status)){
          await client.query('ROLLBACK');
          return res.status(409).json({error:'This booking cannot move from its current stage to the requested stage.'});
        }
      }
      const metadata=record(booking.metadata)?booking.metadata:{};
      const nextMetadata={...metadata,
        ...(notes !== undefined ? {statusNotes:notes} : {}),
        ...(effectiveProgress !== undefined ? {progressPercentage:effectiveProgress} : {})};
      await client.query(`UPDATE bookings SET status=$2,metadata=$3::jsonb,updated_at=now() WHERE id=$1`,
        [req.params.id,status,JSON.stringify(nextMetadata)]);
      await client.query(`INSERT INTO audit_log (actor_user_id,action,entity_type,entity_id,metadata)
        VALUES ($1,'booking.status_updated','booking',$2,$3::jsonb)`,
        [res.locals.authUser.id,req.params.id,JSON.stringify({status,progress:effectiveProgress ?? null})]);
      await client.query('COMMIT');
      return res.json({success:true,bookingId:req.params.id,status:status==='Pending'?'Requested':status,
        notes:nextMetadata.statusNotes || '',progressPercentage:nextMetadata.progressPercentage ?? null});
    }catch(error){
      if(client)await client.query('ROLLBACK').catch(()=>undefined);
      console.error('Booking status update failed:',error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({error:'Unable to update booking status.'});
    }finally{client?.release();}
  });

  router.post('/quotations', requireAuthenticated(pool), async (req: Request, res: Response) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
    const input = parseQuoteInput(req.body);
    if (!input) return res.status(400).json({ error: 'Invalid quotation details. Check booking, dates, items, quantities, discount and GST.' });
    if (res.locals.authUser.role !== 'admin' && res.locals.authUser.role !== 'provider') {
      return res.status(403).json({ error: 'Only admins or providers can create quotations.' });
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const result = await createQuotation(client, input, res.locals.authUser.id, res.locals.authUser.role);
      if (result.kind !== 'created') {
        await client.query('ROLLBACK');
        if (result.kind === 'booking_not_found') return res.status(404).json({ error: 'Booking not found.' });
        if (result.kind === 'booking_terminal') return res.status(409).json({ error: 'Completed, cancelled or rejected bookings cannot receive new quotations.' });
        if (result.kind === 'not_assigned') return res.status(404).json({ error: 'Booking not found.' });
        return res.status(400).json({ error: 'Booking needs customer name, phone and billing location before a quotation can be created.' });
      }
      await client.query('COMMIT');
      return res.status(201).json({ quotation: result.quotation });
    } catch (error) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      console.error('Quotation creation failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to save quotation. Please retry.' });
    } finally {
      client?.release();
    }
  });

  router.post('/quotations/:id/approve', requireAuthenticated(pool), async (req: Request, res: Response) => {
    if (!sameOrigin(req)) return res.status(403).json({ error:'Request origin could not be verified.' });
    if (!UUID.test(req.params.id)) return res.status(400).json({ error:'Invalid quotation ID.' });
    let client: PoolClient | undefined;
    try {
      client = await pool.connect(); await client.query('BEGIN');
      const q = await client.query(`SELECT id,booking_id,customer_user_id,status,valid_until,total,metadata FROM quotations WHERE id=$1 FOR UPDATE`,[req.params.id]);
      const quote = q.rows[0];
      if (!quote) { await client.query('ROLLBACK'); return res.status(404).json({error:'Quotation not found.'}); }
      if (res.locals.authUser.role !== 'admin'
        && (res.locals.authUser.role !== 'customer' || quote.customer_user_id !== res.locals.authUser.id)) {
        await client.query('ROLLBACK');
        return res.status(403).json({error:'Only an admin or the customer associated with this quotation can approve it.'});
      }
      if (quote.status !== 'Sent') { await client.query('ROLLBACK'); return res.status(409).json({error:'Only a sent quotation can be approved.'}); }
      let linkedBookingStatus: string | null = null;
      if (quote.booking_id) {
        const linkedBooking = await client.query(`SELECT id,status FROM bookings WHERE id=$1 FOR UPDATE`, [quote.booking_id]);
        linkedBookingStatus = linkedBooking.rows[0]?.status ?? null;
      }
      if (!canApproveQuotationForBooking(res.locals.authUser.role, linkedBookingStatus)) {
        await client.query('ROLLBACK');
        return res.status(409).json({error:'This quotation cannot be approved because its booking is closed or unavailable.'});
      }
      const expiry = new Date(quote.valid_until);
      if (!Number.isFinite(expiry.getTime()) || expiry.toISOString().slice(0,10) < new Date().toISOString().slice(0,10)) {
        await client.query(`UPDATE quotations SET status='Expired',updated_at=now() WHERE id=$1`,[quote.id]);
        await client.query(`INSERT INTO audit_log (actor_user_id,action,entity_type,entity_id,metadata)
          VALUES ($1,'quotation.expired','quotation',$2,$3::jsonb)`,
          [res.locals.authUser.id,quote.id,JSON.stringify({bookingId:quote.booking_id,expiredDuringApproval:true})]);
        await client.query('COMMIT');
        return res.status(409).json({error:'Quotation has expired.'});
      }
      if (!hasValidQuotationApprovalTotal(quote.total)
        || !record(quote.metadata) || !Array.isArray(quote.metadata.items) || quote.metadata.items.length === 0) {
        await client.query('ROLLBACK'); return res.status(409).json({error:'Quotation has no valid priced items.'});
      }
      await client.query(`UPDATE quotations SET status='Approved',updated_at=now() WHERE id=$1`,[quote.id]);
      if (quote.booking_id) {
        const nextBookingStatus = bookingStatusAfterQuotationApproved(linkedBookingStatus ?? 'Pending');
        if (nextBookingStatus !== linkedBookingStatus) {
          await client.query(`UPDATE bookings SET status=$2,updated_at=now() WHERE id=$1`,[quote.booking_id,nextBookingStatus]);
        }
      }
      await client.query(`INSERT INTO audit_log (actor_user_id,action,entity_type,entity_id,metadata)
        VALUES ($1,'quotation.approved','quotation',$2,$3::jsonb)`,
        [res.locals.authUser.id,quote.id,JSON.stringify({bookingId:quote.booking_id,total:quote.total})]);
      await client.query('COMMIT');
      return res.json({success:true,quotationId:quote.id,status:'Approved'});
    } catch(error) {
      if(client) await client.query('ROLLBACK').catch(()=>undefined);
      console.error('Quotation approval failed:',error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({error:'Unable to approve quotation.'});
    } finally { client?.release(); }
  });

  router.post('/quotations/:id/reject', requireAuthenticated(pool), async (req: Request, res: Response) => {
    if (!sameOrigin(req)) return res.status(403).json({error:'Request origin could not be verified.'});
    if (!UUID.test(req.params.id)) return res.status(400).json({error:'Invalid quotation ID.'});
    let client:PoolClient|undefined;
    try {
      client=await pool.connect(); await client.query('BEGIN');
      const quote=await client.query(`SELECT id,booking_id,customer_user_id,status FROM quotations WHERE id=$1 FOR UPDATE`,[req.params.id]);
      if(!quote.rows[0]){await client.query('ROLLBACK');return res.status(404).json({error:'Quotation not found.'});}
      if (res.locals.authUser.role !== 'admin'
        && (res.locals.authUser.role !== 'customer' || quote.rows[0].customer_user_id !== res.locals.authUser.id)) {
        await client.query('ROLLBACK'); return res.status(403).json({error:'Only an admin or the customer associated with this quotation can reject it.'});
      }
      if(!canRejectQuotation(res.locals.authUser.role, quote.rows[0].status)){
        await client.query('ROLLBACK');return res.status(409).json({error:'Only sent quotations can be rejected by customers; admins may also reject drafts.'});
      }
      await client.query(`UPDATE quotations SET status='Rejected',updated_at=now() WHERE id=$1`,[req.params.id]);
      await client.query(`INSERT INTO audit_log (actor_user_id,action,entity_type,entity_id,metadata)
        VALUES ($1,'quotation.rejected','quotation',$2,'{}'::jsonb)`,[res.locals.authUser.id,req.params.id]);
      await client.query('COMMIT');
      return res.json({success:true,quotationId:req.params.id,status:'Rejected'});
    }catch(error){
      if(client)await client.query('ROLLBACK').catch(()=>undefined);
      console.error('Quotation rejection failed:',error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({error:'Unable to reject quotation.'});
    }finally{client?.release();}
  });

  router.post('/invoices/from-quotation/:id', admin, async (req: Request, res: Response) => {
    if (!sameOrigin(req)) return res.status(403).json({error:'Request origin could not be verified.'});
    if (!UUID.test(req.params.id)) return res.status(400).json({error:'Invalid quotation ID.'});
    const placeOfSupply = text(req.body?.placeOfSupply,120);
    if (!isValidGstPlaceOfSupply(placeOfSupply)) return res.status(400).json({error:'A valid GST place of supply is required.'});
    let client: PoolClient | undefined;
    try {
      client=await pool.connect(); await client.query('BEGIN');
      const q=await client.query(`SELECT id,booking_id,customer_user_id,status,subtotal,tax_amount,total,metadata FROM quotations WHERE id=$1 FOR UPDATE`,[req.params.id]);
      const quote=q.rows[0];
      if(!quote){await client.query('ROLLBACK');return res.status(404).json({error:'Quotation not found.'});}
      if(quote.status!=='Approved'){await client.query('ROLLBACK');return res.status(409).json({error:'Only an approved quotation can become an invoice.'});}
      const existing=await client.query(`SELECT id,invoice_number FROM invoices WHERE quotation_id=$1 LIMIT 1`,[quote.id]);
      if(existing.rows[0]){await client.query('ROLLBACK');return res.status(409).json({error:'An invoice already exists for this quotation.',invoice:existing.rows[0]});}
      const meta=quote.metadata;
      if(!record(meta)||!text(meta.customerName,160)||!text(meta.customerAddress,300)||!Array.isArray(meta.items)||!meta.items.length){
        await client.query('ROLLBACK');return res.status(409).json({error:'Quotation customer details or itemized pricing are incomplete.'});
      }
      // The approved quotation's tax split and total are calculated for its original state.
      // Do not let invoice creation silently change the place of supply and retain stale GST.
      if (!hasMatchingGstStateOfSupply(meta.placeOfSupply, placeOfSupply)) {
        await client.query('ROLLBACK');
        return res.status(409).json({error:'Invoice place of supply must match the approved quotation.'});
      }

      if (!hasMatchingGstTypeForPlaceOfSupply(meta.gstType, placeOfSupply)) {
        await client.query('ROLLBACK');
        return res.status(409).json({error:'Approved quotation GST type does not match its place of supply.'});
      }
      const id=randomUUID();
      const invoiceNumber=`KK-INV-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${randomUUID().slice(0,8).toUpperCase()}`;
      const quoteItems = meta.items as Record<string, unknown>[];
      const subtotal = Number(quote.subtotal);
      const discount = Number(meta.discount || 0);
      const gstRate = Number(meta.gstRate || 0);
      if (!hasValidQuotationInvoiceItems(meta.items, quote.subtotal)
        || !Number.isFinite(discount) || discount < 0 || discount > subtotal
        || !Number.isFinite(gstRate) || gstRate < 0 || gstRate > 28) {
        await client.query('ROLLBACK'); return res.status(409).json({error:'Quotation totals or line items are invalid.'});
      }
      let discountAllocated = 0;
      const invoiceItems = quoteItems.map((item, index) => {
        const quantity = Number(item.quantity), unitPrice = Number(item.unitPrice);
        const lineBase = Math.round(quantity * unitPrice * 100) / 100;
        const share = index === quoteItems.length - 1
          ? Math.round((discount - discountAllocated) * 100) / 100
          : Math.round((discount * lineBase / subtotal) * 100) / 100;
        discountAllocated += share;
        const taxableValue = Math.max(0, Math.round((lineBase - share) * 100) / 100);
        const tax = Math.round(taxableValue * gstRate) / 100;
        const intra = meta.gstType === 'CGST_SGST';
        const cgstAmount = intra ? Math.round(tax / 2 * 100) / 100 : 0;
        const sgstAmount = intra ? Math.round((tax - cgstAmount) * 100) / 100 : 0;
        const igstAmount = intra ? 0 : tax;
        return {
          id: randomUUID(), description: text(item.description, 500), hsnSac: text(item.hsnSac, 40),
          quantity, unit: text(item.unit, 40), unitPrice, taxableValue, gstRate,
          cgstRate: intra ? gstRate / 2 : 0, cgstAmount,
          sgstRate: intra ? gstRate / 2 : 0, sgstAmount,
          igstRate: intra ? 0 : gstRate, igstAmount,
          total: Math.round((taxableValue + cgstAmount + sgstAmount + igstAmount) * 100) / 100,
        };
      });
      const computedTotal = Math.round(invoiceItems.reduce((sum, item) => sum + item.total, 0) * 100) / 100;
      const approvedTotal = Number(quote.total);
      const approvedTax = Number(quote.tax_amount);
      const roundingDelta = Math.round((approvedTotal - computedTotal) * 100) / 100;
      if (!hasValidQuotationInvoiceTotals(approvedTotal, approvedTax, computedTotal, subtotal, discount)) {
        await client.query('ROLLBACK'); return res.status(409).json({error:'Quotation line items and tax do not reconcile to the approved total.'});
      }
      if (roundingDelta !== 0 && invoiceItems.length) {
        const last = invoiceItems[invoiceItems.length - 1];
        if (meta.gstType === 'IGST') last.igstAmount = Math.round((last.igstAmount + roundingDelta) * 100) / 100;
        else last.sgstAmount = Math.round((last.sgstAmount + roundingDelta) * 100) / 100;
        last.total = Math.round((last.total + roundingDelta) * 100) / 100;
      }
      const metadata={...meta,placeOfSupply,invoiceDate:new Date().toISOString().slice(0,10),items:quoteItems,invoiceItems,paidAmount:0};
      const inv=await client.query(
        `INSERT INTO invoices (id,invoice_number,booking_id,quotation_id,customer_user_id,status,payment_status,subtotal,tax_amount,total,issued_at,due_at,notes,created_by,metadata)
         VALUES ($1,$2,$3,$4,$5,'Issued','Unpaid',$6,$7,$8,now(),now()+interval '15 days',$9,$10,$11::jsonb)
         RETURNING id,invoice_number,booking_id,quotation_id,customer_user_id,status,payment_status,subtotal,tax_amount,total,issued_at,due_at,metadata`,
        [id,invoiceNumber,quote.booking_id,quote.id,quote.customer_user_id || null,quote.subtotal,quote.tax_amount,quote.total,text(meta.providerNotes,2000),res.locals.authUser.id,JSON.stringify(metadata)]);
      for(let i=0;i<invoiceItems.length;i++){
        const item=invoiceItems[i];
        await client.query(`INSERT INTO invoice_items (invoice_id,description,quantity,unit_price,line_total,sort_order)
          VALUES ($1,$2,$3,$4,$5,$6)`,
          [id,item.description,item.quantity,item.unitPrice,item.total,i]);
      }
      await client.query(`INSERT INTO audit_log (actor_user_id,action,entity_type,entity_id,metadata)
        VALUES ($1,'invoice.created_from_quotation','invoice',$2,$3::jsonb)`,
        [res.locals.authUser.id,id,JSON.stringify({quotationId:quote.id,bookingId:quote.booking_id,total:quote.total})]);
      await client.query('COMMIT');
      return res.status(201).json({invoice:inv.rows[0]});
    }catch(error){
      if(client)await client.query('ROLLBACK').catch(()=>undefined);
      console.error('Invoice creation failed:',error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({error:'Unable to create invoice.'});
    }finally{client?.release();}
  });

  router.post('/invoices/custom', admin, async (req: Request, res: Response) => {
    if (!sameOrigin(req)) return res.status(403).json({error:'Request origin could not be verified.'});
    const body = record(req.body) ? req.body : {};
    const customerName = text(body.customerName,160);
    const customerPhone = text(body.customerPhone,40);
    const customerEmail = text(body.customerEmail,160);
    const customerAddress = text(body.customerAddress,300);
    const customerGstin = text(body.customerGstin,30);
    const customerPan = text(body.customerPan,20);
    const placeOfSupply = text(body.placeOfSupply,120);
    if (!customerName || !customerAddress || !isValidGstPlaceOfSupply(placeOfSupply)
      || !Array.isArray(body.items) || body.items.length < 1 || body.items.length > 100) {
      return res.status(400).json({error:'Customer name, billing address, actual GST place of supply and priced line items are required.'});
    }
    const items: Record<string, unknown>[] = [];
    for (const raw of body.items) {
      if (!record(raw)) return res.status(400).json({error:'Invalid invoice line item.'});
      const description = text(raw.description,500), hsnSac = text(raw.hsnSac,40);
      const unit = text(raw.unit,40), quantity = amount(raw.quantity), unitPrice = amount(raw.unitPrice);
      const taxableValue = amount(raw.taxableValue), gstRate = amount(raw.gstRate);
      const cgstAmount = amount(raw.cgstAmount), sgstAmount = amount(raw.sgstAmount), igstAmount = amount(raw.igstAmount);
      const total = amount(raw.total);
      if (!description || !unit || quantity === null || quantity <= 0 || unitPrice === null
        || taxableValue === null || taxableValue <= 0 || gstRate === null || gstRate > 28
        || cgstAmount === null || sgstAmount === null || igstAmount === null || total === null || total <= 0
        || Math.abs(quantity * unitPrice - taxableValue) > 0.02
        || Math.abs(total - taxableValue - cgstAmount - sgstAmount - igstAmount) > 0.02
        || !isValidInvoiceGstBreakdown(raw, placeOfSupply.slice(0, 2))) {
        return res.status(400).json({error:'Invoice line items must have consistent quantities, taxable values and calculated GST totals.'});
      }
      items.push({id:randomUUID(),description,hsnSac,unit,quantity,unitPrice,taxableValue,gstRate,
        cgstRate:amount(raw.cgstRate) ?? 0,cgstAmount,sgstRate:amount(raw.sgstRate) ?? 0,sgstAmount,
        igstRate:amount(raw.igstRate) ?? 0,igstAmount,total});
    }
    const subtotal = Math.round(items.reduce((sum,item)=>sum+Number(item.taxableValue),0)*100)/100;
    const totalCgst = Math.round(items.reduce((sum,item)=>sum+Number(item.cgstAmount),0)*100)/100;
    const totalSgst = Math.round(items.reduce((sum,item)=>sum+Number(item.sgstAmount),0)*100)/100;
    const totalIgst = Math.round(items.reduce((sum,item)=>sum+Number(item.igstAmount),0)*100)/100;
    const grandTotal = Math.round(items.reduce((sum,item)=>sum+Number(item.total),0)*100)/100;
    const totalTax = Math.round((totalCgst + totalSgst + totalIgst) * 100) / 100;
    if (!hasValidInvoiceAggregateTotals(subtotal, totalTax, grandTotal)) {
      return res.status(400).json({error:'Invoice subtotal, tax and grand total must be consistent and within the supported amount limit.'});
    }
    let client:PoolClient|undefined;
    try {
      client=await pool.connect(); await client.query('BEGIN');
      const id=randomUUID();
      const invoiceNumber=`KK-INV-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${randomUUID().slice(0,8).toUpperCase()}`;
      const metadata={customerName,customerPhone,customerEmail,customerAddress,customerGstin,customerPan,
        placeOfSupply,invoiceItems:items,cgstAmount:totalCgst,sgstAmount:totalSgst,igstAmount:totalIgst,
        paidAmount:0,amountInWords:''};
      const inv=await client.query(
        `INSERT INTO invoices (id,invoice_number,status,payment_status,subtotal,tax_amount,total,issued_at,due_at,notes,created_by,metadata)
         VALUES ($1,$2,'Issued','Unpaid',$3,$4,$5,now(),now()+interval '15 days',$6,$7,$8::jsonb)
         RETURNING id,invoice_number,status,payment_status,subtotal,tax_amount,total,issued_at,due_at,notes,metadata`,
        [id,invoiceNumber,subtotal,totalTax,grandTotal,text(body.notes,2000),res.locals.authUser.id,JSON.stringify(metadata)]);
      for(let i=0;i<items.length;i++){
        const item=items[i];
        await client.query(`INSERT INTO invoice_items (invoice_id,description,quantity,unit_price,line_total,sort_order)
          VALUES ($1,$2,$3,$4,$5,$6)`,[id,item.description,item.quantity,item.unitPrice,item.total,i]);
      }
      await client.query(`INSERT INTO audit_log (actor_user_id,action,entity_type,entity_id,metadata)
        VALUES ($1,'invoice.created_manually','invoice',$2,$3::jsonb)`,
        [res.locals.authUser.id,id,JSON.stringify({invoiceNumber,grandTotal,customerName})]);
      await client.query('COMMIT');
      return res.status(201).json({invoice:inv.rows[0]});
    } catch(error) {
      if(client) await client.query('ROLLBACK').catch(()=>undefined);
      console.error('Manual invoice creation failed:',error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({error:'Unable to save manual invoice.'});
    } finally {client?.release();}
  });

  router.patch('/invoices/:id/payment-status', admin, async (req: Request, res: Response) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: 'Request origin could not be verified.' });
    if (!UUID.test(req.params.id)) return res.status(400).json({ error: 'Invalid invoice ID.' });
    const nextStatus = text(req.body?.status, 30);
    if (nextStatus !== 'Unpaid' && nextStatus !== 'Cancelled') {
      return res.status(400).json({ error: 'Only Unpaid or Cancelled can be set manually.' });
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const invoiceResult = await client.query(
        'SELECT id, payment_status FROM invoices WHERE id=$1 FOR UPDATE',
        [req.params.id],
      );
      const invoice = invoiceResult.rows[0];
      if (!invoice) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Invoice not found.' });
      }
      if (await hasPendingCashfreeCheckout(client, req.params.id)) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'A pending online checkout must be resolved before changing invoice payment status.' });
      }
      const payments = await client.query(
        "SELECT COALESCE(SUM(amount),0) AS paid_amount FROM payment_records WHERE invoice_id=$1 AND status IN ('Paid','Partially Paid')",
        [req.params.id],
      );
      const paidAmount = Number(payments.rows[0]?.paid_amount ?? 0);
      if (!Number.isFinite(paidAmount)
        || !canManuallySetInvoiceStatus(invoice.payment_status, paidAmount, nextStatus)) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'Invoices with recorded payments cannot be reset or cancelled. Payment status is calculated from successful payment records.' });
      }
      await client.query(
        'UPDATE invoices SET payment_status=$2, updated_at=now() WHERE id=$1',
        [req.params.id, nextStatus],
      );
      await client.query(
        `INSERT INTO audit_log (actor_user_id,action,entity_type,entity_id,metadata)
         VALUES ($1,'invoice.payment_status_updated','invoice',$2,$3::jsonb)`,
        [res.locals.authUser.id, req.params.id, JSON.stringify({ previousStatus: invoice.payment_status, paymentStatus: nextStatus })],
      );
      await client.query('COMMIT');
      return res.json({ invoiceId: req.params.id, paymentStatus: nextStatus });
    } catch (error) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      console.error('Invoice payment status update failed:', error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({ error: 'Unable to update invoice payment status.' });
    } finally {
      client?.release();
    }
  });

  router.post('/payments', admin, async (req: Request, res: Response) => {
    if(!sameOrigin(req))return res.status(403).json({error:'Request origin could not be verified.'});
    const input = parsePaymentInput(req.body);
    if (!input) return res.status(400).json({error:'A confirmed payment requires a valid invoice, positive amount, payment mode and idempotency key.'});
    const { invoiceId, paymentMode: mode, amount: paid, transactionReference: transactionRef, idempotencyKey: key } = input;
    let client:PoolClient|undefined;
    try{
      client=await pool.connect();await client.query('BEGIN');
      await lockPaymentIdempotencyKey(client, key, transactionRef);
      const priorFull = await client.query(
        `SELECT p.id,p.receipt_number,p.status,p.invoice_id,p.amount,p.payment_mode,p.transaction_reference,i.payment_status,
          (SELECT COALESCE(SUM(pr.amount),0) FROM payment_records pr WHERE pr.invoice_id=i.id AND pr.status IN ('Paid','Partially Paid')) AS invoice_paid_amount,
          i.booking_id,
          (SELECT COALESCE(SUM(pr.amount),0) FROM payment_records pr WHERE pr.booking_id=i.booking_id AND pr.status IN ('Paid','Partially Paid')) AS booking_paid_amount,
          (SELECT COALESCE(SUM(bi.total),0) FROM invoices bi WHERE bi.booking_id=i.booking_id) AS booking_billed_amount
         FROM payment_records p JOIN invoices i ON i.id=p.invoice_id WHERE p.idempotency_key=$1`, [key]);
      if (priorFull.rows[0]) {
        const existing = priorFull.rows[0];
        if (!isSamePaymentRequest(existing, { invoiceId, amount: paid, paymentMode: mode, transactionReference: transactionRef })) {
          await client.query('ROLLBACK');
          return res.status(409).json({ error: 'Idempotency key was already used for a different payment.' });
        }
        const bookingPaymentStatus = isFullyPaid(existing.booking_paid_amount, existing.booking_billed_amount)
          ? 'Paid' : Number(existing.booking_paid_amount) > 0 ? 'Partially Paid' : 'Unpaid';
        await client.query('COMMIT');
        return res.status(200).json({
          payment: existing, duplicate: true, invoicePaymentStatus: existing.payment_status,
          invoicePaidAmount: Number(existing.invoice_paid_amount),
          bookingPaidAmount: Number(existing.booking_paid_amount),
          bookingPaymentStatus,
        });
      }
      const inv=await client.query(`SELECT id,invoice_number,booking_id,total,payment_status,metadata FROM invoices WHERE id=$1 FOR UPDATE`,[invoiceId]);
      const invoice=inv.rows[0];
      if(!invoice){await client.query('ROLLBACK');return res.status(404).json({error:'Invoice not found.'});}
      // The invoice row lock serializes this check with Cashfree order creation.
      // Do not record an offline payment while a gateway order for the old balance is pending.
      if (await hasPendingCashfreeCheckout(client, invoiceId)) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'An online checkout is still pending for this invoice. Wait for it to expire or have the customer complete/refresh checkout before recording a manual payment.' });
      }
      let bookingLockedForCashLimit = false;
      if (mode === 'Cash on Site') {
        const settingsResult = await client.query<{ setting_value: unknown }>(
          `SELECT setting_value FROM app_settings
           WHERE setting_key=$1 AND visibility='admin'
           LIMIT 1 FOR SHARE`,
          ['admin.company_settings'],
        );
        const cashPolicy = resolveCashOnSitePolicy(settingsResult.rows[0]?.setting_value);
        if (!cashPolicy) {
          await client.query('ROLLBACK');
          return res.status(503).json({ error: 'Cash collection policy could not be verified. Review the company payment settings.' });
        }
        if (!cashPolicy.enabled || cashPolicy.maxAmount <= 0) {
          await client.query('ROLLBACK');
          return res.status(409).json({ error: 'Cash on Site collection is currently disabled by company payment policy.' });
        }
        if (invoice.booking_id) {
          // Serialize Cash on Site totals across every invoice belonging to this job.
          await lockBookingForPaymentReconciliation(client, invoice.booking_id);
          bookingLockedForCashLimit = true;
        }
        const cashCollectedResult = invoice.booking_id
          ? await client.query(
            `SELECT COALESCE(SUM(amount),0) AS collected FROM payment_records
             WHERE booking_id=$1 AND payment_mode='Cash on Site'
               AND status IN ('Paid','Partially Paid')`,
            [invoice.booking_id],
          )
          : await client.query(
            `SELECT COALESCE(SUM(amount),0) AS collected FROM payment_records
             WHERE invoice_id=$1 AND payment_mode='Cash on Site'
               AND status IN ('Paid','Partially Paid')`,
            [invoiceId],
          );
        const alreadyCollected = Number(cashCollectedResult.rows[0]?.collected ?? 0);
        if (exceedsCashOnSiteJobLimit(paid, alreadyCollected, cashPolicy.maxAmount)) {
          await client.query('ROLLBACK');
          return res.status(409).json({
            error: `Cash on Site payments cannot exceed the configured per-job limit of ₹${cashPolicy.maxAmount.toLocaleString('en-IN')} including earlier cash collections.`,
          });
        }
      }
      const sum=await client.query(`SELECT COALESCE(SUM(amount),0) AS paid FROM payment_records WHERE invoice_id=$1 AND status IN ('Paid','Partially Paid')`,[invoiceId]);
      const already=Number(sum.rows[0].paid), total=Number(invoice.total);
      if (exceedsOutstandingBalance(paid, total, already)) { await client.query('ROLLBACK'); return res.status(409).json({error:'Payment exceeds the outstanding invoice balance.'}); }
      if(transactionRef){
        const dup=await client.query(`SELECT id FROM payment_records WHERE lower(transaction_reference)=lower($1) AND status IN ('Paid','Partially Paid') LIMIT 1`,[transactionRef]);
        if(dup.rows[0]){await client.query('ROLLBACK');return res.status(409).json({error:'This transaction reference is already recorded.'});}
      }
      const id=randomUUID(), receiptNumber=`KK-REC-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${randomUUID().slice(0,8).toUpperCase()}`;
      const newPaid=Math.round((already+paid)*100)/100, status=isFullyPaid(newPaid,total)?'Paid':'Partially Paid';
      const metadata={paymentMode:mode,transactionReference:transactionRef,recordedBy:res.locals.authUser.id};
      const payment=await client.query(
        `INSERT INTO payment_records (id,receipt_number,booking_id,invoice_id,amount,currency,payment_mode,status,transaction_reference,idempotency_key,recorded_by,paid_at,metadata)
         VALUES ($1,$2,$3,$4,$5,'INR',$6,'Paid',$7,$8,$9,now(),$10::jsonb)
         RETURNING id,receipt_number,booking_id,invoice_id,amount,currency,payment_mode,status,transaction_reference,paid_at,metadata`,
        [id,receiptNumber,invoice.booking_id,invoiceId,paid,mode,transactionRef||null,key,res.locals.authUser.id,JSON.stringify(metadata)]);
      await client.query(`UPDATE invoices SET payment_status=$2,updated_at=now() WHERE id=$1`,[invoiceId,status]);
      let bookingPaidAmount = 0;
      let bookingPaymentStatus = status;
      if(invoice.booking_id){
        if (!bookingLockedForCashLimit) await lockBookingForPaymentReconciliation(client, invoice.booking_id);
        const totals=await client.query(
          `SELECT
            (SELECT COALESCE(SUM(amount),0) FROM payment_records WHERE booking_id=$1 AND status IN ('Paid','Partially Paid')) AS paid,
            (SELECT COALESCE(SUM(total),0) FROM invoices WHERE booking_id=$1) AS billed`,
          [invoice.booking_id]);
        bookingPaidAmount = Number(totals.rows[0].paid);
        const bookingBilled = Number(totals.rows[0].billed);
        bookingPaymentStatus = isFullyPaid(bookingPaidAmount, bookingBilled)
          ? 'Paid' : bookingPaidAmount > 0 ? 'Partially Paid' : 'Unpaid';
        await client.query(`UPDATE bookings SET payment_status=$2,updated_at=now() WHERE id=$1`,
          [invoice.booking_id,bookingPaymentStatus]);
      }
      await client.query(`INSERT INTO audit_log (actor_user_id,action,entity_type,entity_id,metadata)
        VALUES ($1,'payment.recorded','payment_record',$2,$3::jsonb)`,
        [res.locals.authUser.id,id,JSON.stringify({invoiceId,amount:paid,receiptNumber,status})]);
      await client.query('COMMIT');
      return res.status(201).json({payment:payment.rows[0],invoicePaymentStatus:status,invoicePaidAmount:newPaid,bookingPaidAmount,bookingPaymentStatus});
    }catch(error){
      if(client)await client.query('ROLLBACK').catch(()=>undefined);
      console.error('Payment recording failed:',error instanceof Error ? error.name : 'UnknownError');
      return res.status(503).json({error:'Unable to record payment.'});
    }finally{client?.release();}
  });
  return router;
}
