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
