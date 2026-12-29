/** Convert an INR amount to integer paise. Invalid or unsafe values fail closed. */
export function toPaise(value: unknown): number | null {
  const amount = typeof value === 'number'
    ? value
    : typeof value === 'string' && value.trim() !== ''
      ? Number(value)
      : Number.NaN;
  if (!Number.isFinite(amount) || amount < 0) return null;
  const paise = Math.round((amount + Number.EPSILON) * 100);
  return Number.isSafeInteger(paise) ? paise : null;
}

/** Return true when a payment would exceed the exact remaining invoice balance. */
export function exceedsOutstandingBalance(paymentAmount: unknown, invoiceTotal: unknown, alreadyPaid: unknown): boolean {
  const paymentPaise = toPaise(paymentAmount);
  const totalPaise = toPaise(invoiceTotal);
  const paidPaise = toPaise(alreadyPaid);
  if (paymentPaise === null || totalPaise === null || paidPaise === null
    || paymentPaise <= 0 || totalPaise <= 0 || paidPaise > totalPaise) return true;
  return paymentPaise > totalPaise - paidPaise;
}

/** For final settlement, allow a balance below the usual ₹500 input minimum. */
export function getFullPaymentInputMinimum(balanceDue: unknown, minimumAmount = 500): number {
  const balancePaise = toPaise(balanceDue);
  const minimumPaise = toPaise(minimumAmount);
  if (balancePaise === null || minimumPaise === null) return 0;
  return Math.min(balancePaise, minimumPaise) / 100;
}

/** Mark an invoice/job Paid only when collected paise meet or exceed billed paise. */
export function isFullyPaid(paidAmount: unknown, billedAmount: unknown): boolean {
  const paidPaise = toPaise(paidAmount);
  const billedPaise = toPaise(billedAmount);
  return paidPaise !== null && billedPaise !== null && billedPaise > 0 && paidPaise >= billedPaise;
}
