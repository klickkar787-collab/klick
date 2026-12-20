import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeIndianMobile } from '../src/utils/indianMobile.ts';

test('normalizes valid Indian mobile numbers with optional +91 prefix and separators', () => {
  assert.equal(normalizeIndianMobile('9876543210'), '9876543210');
  assert.equal(normalizeIndianMobile('+91 98765 43210'), '9876543210');
  assert.equal(normalizeIndianMobile('+91-98765-43210'), '9876543210');
  assert.equal(normalizeIndianMobile('(98765) 43210'), '9876543210');
});

test('rejects invalid Indian mobile numbers', () => {
  for (const value of ['', '+91 ', '1234567890', '5876543210', '987654321', '98765432100', '+1 9876543210', '919876543210']) {
    assert.equal(normalizeIndianMobile(value), null, value);
  }
});
