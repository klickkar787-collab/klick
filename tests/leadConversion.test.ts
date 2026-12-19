import assert from 'node:assert/strict';
import test from 'node:test';
import { assertLeadCanConvert } from '../src/utils/leadConversion.ts';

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
