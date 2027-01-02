export interface InvoiceRevenueInput {
  grandTotal: number;
  paymentStatus: string;
  paidAmount?: number | null;
}

export interface InvoiceRevenueTotals {
  paidRevenue: number;
  outstandingReceivables: number;
}

/** Calculates collected and outstanding invoice value using only confirmed payments. */
export function calculateInvoiceRevenueTotals(
  invoices: ReadonlyArray<InvoiceRevenueInput>,
): InvoiceRevenueTotals {
  let paidPaiseTotal = 0;
  let outstandingPaiseTotal = 0;

  for (const invoice of invoices) {
    const grandTotal = Number(invoice.grandTotal);
    if (!Number.isFinite(grandTotal) || grandTotal <= 0) continue;

    const totalPaise = Math.round(grandTotal * 100);
    if (!Number.isSafeInteger(totalPaise) || totalPaise <= 0
      || invoice.paymentStatus === 'Cancelled' || invoice.paymentStatus === 'Refunded') continue;

    let collectedPaise = 0;
    if (invoice.paymentStatus === 'Paid') {
      // A Paid invoice is fully settled, including legacy records without paidAmount.
      collectedPaise = totalPaise;
    } else if (invoice.paymentStatus === 'Partially Paid') {
      const paidAmount = Number(invoice.paidAmount ?? 0);
      if (Number.isFinite(paidAmount) && paidAmount > 0) {
        collectedPaise = Math.min(totalPaise, Math.round(paidAmount * 100));
      }
    }

    paidPaiseTotal += collectedPaise;
    outstandingPaiseTotal += totalPaise - collectedPaise;
  }

  return {
    paidRevenue: paidPaiseTotal / 100,
    outstandingReceivables: outstandingPaiseTotal / 100,
  };
}
