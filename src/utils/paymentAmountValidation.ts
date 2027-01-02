import { toPaise } from './money.ts';

export type ManualPaymentPlan = 'Advance Payment' | 'Part Payment' | 'Full Payment';

/** Validate admin-entered offline collection amounts before recording a payment. */
export function validateManualPaymentAmount(
  amount: number,
  balanceDue: number,
  paymentPlan: ManualPaymentPlan,
): string | null {
  if (!Number.isFinite(balanceDue) || balanceDue <= 0) {
    return 'This invoice has no valid outstanding balance.';
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return 'Enter a valid payment amount greater than zero.';
  }

  const amountPaise = Math.round(amount * 100);
  const balancePaise = Math.round(balanceDue * 100);
  if (amountPaise > balancePaise) {
    return 'Payment amount cannot exceed the outstanding invoice balance.';
  }
  if (paymentPlan === 'Full Payment' && amountPaise !== balancePaise) {
    return 'Full Payment must match the exact outstanding invoice balance.';
  }
  if (paymentPlan !== 'Full Payment' && amountPaise < 50_000) {
    return 'Advance and Part Payments must be at least ₹500. Select Full Payment when the remaining balance is below ₹500.';
  }
  return null;
}

/** Suggest a valid advance without exceeding the balance; sub-₹500 balances use Full Payment. */
export function getSuggestedAdvanceAmount(balanceDue: number, defaultAdvance: number): number {
  const balancePaise = toPaise(balanceDue);
  const advancePaise = toPaise(defaultAdvance);
  if (balancePaise === null || advancePaise === null || balancePaise < 50_000 || advancePaise === 0) return 0;
  return Math.min(balancePaise, Math.max(50_000, advancePaise)) / 100;
}
