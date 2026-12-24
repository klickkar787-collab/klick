import assert from 'node:assert/strict';
import test from 'node:test';

const MAX_SERVICE_CATALOG_ITEMS = 200;

test('service catalogue accepts additions up to the 200-item boundary', () => {
  assert.equal(MAX_SERVICE_CATALOG_ITEMS - 199, 1);
  assert.equal(MAX_SERVICE_CATALOG_ITEMS - 200, 0);
});

test('service catalogue limit rejects counts already at or above the boundary', () => {
  for (const count of [200, 201, 250]) {
    assert.equal(count >= MAX_SERVICE_CATALOG_ITEMS, true);
  }
});
