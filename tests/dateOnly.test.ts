import assert from 'node:assert/strict';
import test from 'node:test';

import { isValidDateOnly } from '../src/utils/dateOnly.ts';

test('date-only validation accepts valid ISO calendar dates', () => {
  assert.equal(isValidDateOnly('2027-12-31'), true);
  assert.equal(isValidDateOnly('2028-02-29'), true);
  assert.equal(isValidDateOnly('2026-01-01'), true);
});

test('date-only validation rejects impossible dates and malformed values', () => {
  for (const value of [
    '2027-02-29',
    '2026-02-30',
    '2026-13-01',
    '2026-00-10',
    '2026-1-01',
    '26-01-01',
    '',
    null,
    20261231,
    [],
  ]) {
    assert.equal(isValidDateOnly(value), false, `Expected invalid date: ${String(value)}`);
  }
});
