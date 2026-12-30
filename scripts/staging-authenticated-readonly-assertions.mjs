import assert from 'node:assert/strict';

const SNAPSHOT_COLLECTIONS = ['bookings', 'quotations', 'invoices', 'payments', 'providers'];

export function assertWorkflowSnapshotScope(payload, role, userId) {
  for (const key of SNAPSHOT_COLLECTIONS) {
    assert.ok(Array.isArray(payload?.[key]), `The ${role} workflow snapshot must include a ${key} array.`);
  }

  if (role === 'provider') {
    assert.deepEqual(payload.invoices, [], 'Provider snapshots must not expose invoice collections.');
    assert.deepEqual(payload.payments, [], 'Provider snapshots must not expose payment collections.');
    assert.equal(payload.providers.length, 1, 'Provider snapshots must include exactly one active profile for the authenticated provider.');
    assert.equal(payload.providers[0]?.user_id, userId, 'Provider snapshots must identify the authenticated provider profile.');
    const providerIds = new Set(payload.providers.map((provider) => provider.id));
    assert.ok(payload.bookings.every((booking) => providerIds.has(booking.assigned_provider_id)), 'Provider snapshots must contain only bookings assigned to that provider.');
    const providerBookingIds = new Set(payload.bookings.map((booking) => booking.id));
    assert.ok(payload.quotations.every((quotation) => providerBookingIds.has(quotation.booking_id)), 'Provider quotations must belong to bookings assigned to that provider.');
  }

  if (role === 'customer') {
    assert.deepEqual(payload.providers, [], 'Customer snapshots must not expose the provider directory.');
    for (const collection of ['bookings', 'quotations', 'invoices']) {
      assert.ok(payload[collection].every((record) => record.customer_user_id === userId), `Customer ${collection} must belong to the authenticated account.`);
    }
    const customerInvoiceIds = new Set(payload.invoices.map((invoice) => invoice.id));
    assert.ok(payload.payments.every((payment) => payment.invoice_id
      ? customerInvoiceIds.has(payment.invoice_id)
      : payment.customer_user_id === userId), 'Customer payments must be linked to an owned invoice or belong directly to the authenticated account.');
  }
}
