import type { PaymentStatus } from '../types/index.ts';

/**
 * Only invoices without recorded successful payments may be manually reset
 * or cancelled. Paid states are derived from successful payment records.
 */
export function canManuallySetInvoiceStatus(
  currentStatus: PaymentStatus,
  paidAmount: number | undefined,
  nextStatus: PaymentStatus,
): boolean {
  if (nextStatus !== 'Unpaid' && nextStatus !== 'Cancelled') return false;
  if (currentStatus === 'Paid' || currentStatus === 'Partially Paid' || currentStatus === 'Refunded') return false;
  if (paidAmount === undefined) return true;
  if (!Number.isFinite(paidAmount) || paidAmount < 0) return false;
  return Math.round(paidAmount * 100) === 0;
}
