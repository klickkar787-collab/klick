import assert from 'node:assert/strict';
import test from 'node:test';

import { calculateGSTBreakdown, getInvoiceGstDisplayType } from '../src/utils/gstHelper.ts';
import { isValidGstPlaceOfSupply } from '../src/utils/gstStateCodes.ts';

test('GST place-of-supply validation accepts exact state and territory labels only', () => {
  assert.equal(isValidGstPlaceOfSupply('09-Uttar Pradesh'), true);
  assert.equal(isValidGstPlaceOfSupply('07-Delhi'), true);
  assert.equal(isValidGstPlaceOfSupply('97-Other Territory'), true);

  for (const value of [
    '',
    '09-Delhi',
    '07-Uttar Pradesh',
    '99-Unknown Territory',
    '7-Delhi',
    '09-Uttar Pradesh Extra',
  ]) {
    assert.equal(isValidGstPlaceOfSupply(value), false, value);
  }
});

test('GST invoice helper identifies only validated place-of-supply values', () => {
  assert.equal(getInvoiceGstDisplayType('09-Uttar Pradesh'), 'CGST_SGST');
  assert.equal(getInvoiceGstDisplayType('07-Delhi'), 'IGST');
  assert.equal(getInvoiceGstDisplayType('99-Unknown Territory'), 'UNKNOWN');
});

test('GST breakdown calculates intra-state and inter-state tax correctly', () => {
  const intraState = calculateGSTBreakdown(100_000, '09', 18);
  assert.equal(intraState.type, 'CGST_SGST');
  assert.equal(intraState.cgstAmount, 9_000);
  assert.equal(intraState.sgstAmount, 9_000);
  assert.equal(intraState.igstAmount, 0);
  assert.equal(intraState.grandTotal, 118_000);

  const interState = calculateGSTBreakdown(100_000, '07', 18);
  assert.equal(interState.type, 'IGST');
  assert.equal(interState.cgstAmount, 0);
  assert.equal(interState.sgstAmount, 0);
  assert.equal(interState.igstAmount, 18_000);
  assert.equal(interState.grandTotal, 118_000);
});

test('GST breakdown rejects unknown and inherited state-code keys instead of treating them as IGST', () => {
  for (const code of ['99', '00', 'toString', 'constructor', '__proto__']) {
    assert.throws(
      () => calculateGSTBreakdown(100_000, code, 18),
      /valid GST place-of-supply state code/,
      code,
    );
  }
});
