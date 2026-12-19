import assert from 'node:assert/strict';
import test from 'node:test';
import { acquireLeadConversionLock, assertLeadCanConvert } from '../src/utils/leadConversion.ts';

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
