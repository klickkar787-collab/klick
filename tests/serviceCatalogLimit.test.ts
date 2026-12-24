import assert from 'node:assert/strict';
import test from 'node:test';

import { MAX_SERVICE_CATALOG_ITEMS, getServiceCatalogAvailableSlots } from '../src/utils/serviceCatalogLimit.ts';

test('service catalogue accepts additions up to the 200-item boundary', () => {
  assert.equal(MAX_SERVICE_CATALOG_ITEMS, 200);
  assert.equal(getServiceCatalogAvailableSlots(0), 200);
  assert.equal(getServiceCatalogAvailableSlots(199), 1);
});

test('service catalogue has no available slots at or above the boundary', () => {
  for (const count of [200, 201, 250]) {
    assert.equal(getServiceCatalogAvailableSlots(count), 0);
  }
});

test('invalid catalogue counts fail closed', () => {
  for (const count of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(getServiceCatalogAvailableSlots(count), 0);
  }
});
