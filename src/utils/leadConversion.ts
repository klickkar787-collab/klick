/**
 * Parse a plain INR lead budget into a safe whole-rupee estimate.
 * Supports standard ₹ / Rs prefixes and correctly grouped comma separators.
 */
export function parseLeadBudgetAmount(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  if (!normalized) return null;
  const match = normalized.match(/^(?:₹\s*|rs\.?\s*)?((?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3}))$/i);
  if (!match) return null;
  const parsed = Number(match[1].replace(/,/g, ''));
  return Number.isSafeInteger(parsed) ? parsed : null;
}

/** Keep the original enquiry budget for audit/display while storing a numeric indicative estimate for booking hydration. */
export function createLeadBudgetMetadata(value: unknown): { budgetEstimate: number | null; budgetOriginal: string } {
  const estimate = parseLeadBudgetAmount(value);
  return {
    budgetEstimate: estimate !== null && estimate > 0 ? estimate : null,
    budgetOriginal: typeof value === 'string' ? value.trim().slice(0, 80) : '',
  };
}

export interface ConvertibleLead {
  status: string;
  linkedBookingId?: string;
}

/**
 * Prevent an already-converted lead from creating another booking.
 * This is a UI-level guard; the authoritative check must also exist in a
 * transactional server endpoint before conversion is made database-backed.
 */
export function assertLeadCanConvert(lead: ConvertibleLead | null | undefined): asserts lead is ConvertibleLead {
  if (!lead) throw new Error('Lead not found');
  if (lead.status === 'Converted' || Boolean(lead.linkedBookingId)) {
    throw new Error('This lead has already been converted to a booking. Open the linked booking instead of creating another.');
  }
}


/**
 * Acquire a synchronous in-memory lock to stop duplicate UI actions before
 * React state updates. This is not a substitute for a database transaction.
 */
export function acquireLeadConversionLock(
  lockedLeadIds: Set<string>,
  leadId: string
): (() => void) | null {
  if (lockedLeadIds.has(leadId)) return null;
  lockedLeadIds.add(leadId);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    lockedLeadIds.delete(leadId);
  };
}
