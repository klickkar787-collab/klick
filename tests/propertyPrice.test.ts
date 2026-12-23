import assert from 'node:assert/strict';
import test from 'node:test';

import { formatPropertyPrice } from '../src/utils/propertyPrice';

test('property prices that are missing, invalid, zero or negative stay Price on Request', () => {
  for (const value of [null, undefined, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, -1]) {
    assert.equal(formatPropertyPrice(value), 'Price on Request');
  }
});

test('valid property prices use Indian rupee currency formatting', () => {
  assert.equal(formatPropertyPrice(123456.78), '₹1,23,456.78');
  assert.equal(formatPropertyPrice(500000), '₹5,00,000.00');
});
