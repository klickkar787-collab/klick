export const CASHFREE_RETURN_MAX_ATTEMPTS = 5;
export const CASHFREE_RETURN_RETRY_DELAY_MS = 2_000;

export type CashfreeReturnAction = 'paid' | 'retry' | 'stop';

/**
 * Decide how the customer portal handles a Cashfree browser return.
 * Only a successful same-origin verification response with status Paid can finish checkout.
 */
export function getCashfreeReturnAction(
  responseOk: boolean,
  payload: unknown,
  attempt: number,
): CashfreeReturnAction {
  if (!responseOk || !payload || typeof payload !== 'object' || Array.isArray(payload)) return 'stop';

  const status = (payload as { status?: unknown }).status;
  if (status === 'Paid') return 'paid';
  if (status !== 'Pending') return 'stop';

  if (!Number.isInteger(attempt) || attempt < 0 || attempt >= CASHFREE_RETURN_MAX_ATTEMPTS - 1) return 'stop';
  return 'retry';
}
