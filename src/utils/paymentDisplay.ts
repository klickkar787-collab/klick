import type { PaymentMode, PaymentRecord } from '../types/index.ts';

/** Bank account remittance details apply only to payment modes that settle by bank transfer. */
export function shouldShowCorporateBankDestination(paymentMode: PaymentMode): boolean {
  return ['NEFT', 'RTGS', 'IMPS', 'Bank Transfer', 'Demand Draft (DD)', 'Bank Transfer (NEFT/RTGS)'].includes(paymentMode);
}

/** Cashfree may resolve checkout() with an error object instead of rejecting its promise. */
export function hasCashfreeCheckoutError(result: unknown): boolean {
  return Boolean(result && typeof result === 'object' && 'error' in result
    && (result as { error?: unknown }).error);
}

/** Only show customer-visible receipts for settled payments attached to the selected invoice. */
export function getConfirmedInvoiceReceipts(payments: readonly PaymentRecord[], invoiceId: string): PaymentRecord[] {
  return payments.filter((payment) => payment.invoiceId === invoiceId
    && (payment.status === 'Paid' || payment.status === 'Partially Paid'));
}
