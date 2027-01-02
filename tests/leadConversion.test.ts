import assert from 'node:assert/strict';
import test from 'node:test';
import { acquireLeadConversionLock, assertLeadCanConvert, createLeadBudgetMetadata, parseLeadBudgetAmount } from '../src/utils/leadConversion.ts';

test('lead budget parser converts INR symbols, Rs prefixes, and grouped rupee amounts', () => {
  assert.equal(parseLeadBudgetAmount('₹10,000'), 10000);
  assert.equal(parseLeadBudgetAmount('₹ 10,000'), 10000);
  assert.equal(parseLeadBudgetAmount('Rs. 10,000'), 10000);
  assert.equal(parseLeadBudgetAmount('Rs 10000'), 10000);
  assert.equal(parseLeadBudgetAmount('₹1,00,000'), 100000);
  assert.equal(parseLeadBudgetAmount('Rs. 12,34,567'), 1234567);
  assert.equal(parseLeadBudgetAmount('10000'), 10000);
  assert.equal(parseLeadBudgetAmount('  ₹250000  '), 250000);
});

test('lead budget parser rejects malformed, fractional, unsafe, and non-text amounts', () => {
  assert.equal(parseLeadBudgetAmount(''), null);
  assert.equal(parseLeadBudgetAmount('Price on Request'), null);
  assert.equal(parseLeadBudgetAmount('10,00'), null);
  assert.equal(parseLeadBudgetAmount('10,00'), null);
  assert.equal(parseLeadBudgetAmount('1,00,00'), null);
  assert.equal(parseLeadBudgetAmount('₹10,000.50'), null);
  assert.equal(parseLeadBudgetAmount('₹999999999999999999999'), null);
  assert.equal(parseLeadBudgetAmount(10000), null);
});

test('lead conversion metadata persists a numeric estimate and preserves the original INR budget text', () => {
  assert.deepEqual(createLeadBudgetMetadata('₹1,00,000'), {
    budgetEstimate: 100000,
    budgetOriginal: '₹1,00,000',
  });
  assert.deepEqual(createLeadBudgetMetadata('Rs. 12,34,567'), {
    budgetEstimate: 1234567,
    budgetOriginal: 'Rs. 12,34,567',
  });
  assert.deepEqual(createLeadBudgetMetadata('Price on Request'), {
    budgetEstimate: null,
    budgetOriginal: 'Price on Request',
  });
  assert.deepEqual(createLeadBudgetMetadata(''), {
    budgetEstimate: null,
    budgetOriginal: '',
  });
});

test('allows a lead without a linked booking to be converted', () => {
  assert.doesNotThrow(() => assertLeadCanConvert({ status: 'Qualified' }));
});

test('blocks a lead already marked as converted', () => {
  assert.throws(
    () => assertLeadCanConvert({ status: 'Converted' }),
    /already been converted to a booking/
  );
});

test('blocks a lead with a linked booking even if its status is stale', () => {
  assert.throws(
    () => assertLeadCanConvert({ status: 'Qualified', linkedBookingId: 'bk-existing' }),
    /already been converted to a booking/
  );
});

test('reports a missing lead clearly', () => {
  assert.throws(() => assertLeadCanConvert(undefined), /Lead not found/);
});


test('synchronous conversion lock rejects a rapid duplicate acquisition', () => {
  const locks = new Set<string>();
  const release = acquireLeadConversionLock(locks, 'lead-1');
  assert.equal(typeof release, 'function');
  assert.equal(acquireLeadConversionLock(locks, 'lead-1'), null);
});

test('conversion lock can be released after a failed booking attempt', () => {
  const locks = new Set<string>();
  const release = acquireLeadConversionLock(locks, 'lead-2');
  assert.equal(typeof release, 'function');
  release?.();
  assert.equal(typeof acquireLeadConversionLock(locks, 'lead-2'), 'function');
});

test('releasing a conversion lock more than once is safe', () => {
  const locks = new Set<string>();
  const release = acquireLeadConversionLock(locks, 'lead-3');
  release?.();
  assert.doesNotThrow(() => release?.());
});
