import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MAX_SERVICE_CATALOG_ITEMS,
  addServiceWithinLimit,
  createUniqueServiceId,
  getServiceCatalogAvailableSlots,
  getServiceDraftImportCount,
  importServiceDraftsWithinLimit,
} from '../src/utils/serviceCatalogLimit.ts';

type Draft = {
  id: string;
  basePrice: number;
  priceOnRequest: boolean;
  published: boolean;
};

const draft = (id: string): Draft => ({
  id,
  basePrice: 125,
  priceOnRequest: false,
  published: true,
});

test('service catalogue accepts additions up to the 200-item boundary', () => {
  const existing = Array.from({ length: 199 }, (_, index) => draft(`existing-${index}`));
  const updated = addServiceWithinLimit(existing, draft('last-slot'));
  assert.equal(updated.length, MAX_SERVICE_CATALOG_ITEMS);
  assert.equal(updated[0].id, 'last-slot');
});

test('service catalogue rejects a new service at the 200-item boundary', () => {
  const existing = Array.from({ length: 200 }, (_, index) => draft(`existing-${index}`));
  assert.throws(() => addServiceWithinLimit(existing, draft('over-limit')), /limited to 200 items/);
});

test('draft import fills only remaining slots, skips duplicates, and forces safe draft defaults', () => {
  const existing = Array.from({ length: 199 }, (_, index) => draft(`existing-${index}`));
  const result = importServiceDraftsWithinLimit(existing, [
    draft('existing-0'),
    draft('new-one'),
    draft('new-two'),
    draft('new-one'),
  ]);
  assert.equal(result.addedCount, 1);
  assert.equal(result.services.length, 200);
  assert.deepEqual(result.services[0], {
    id: 'new-one',
    basePrice: 0,
    priceOnRequest: true,
    published: false,
  });
});

test('draft import count excludes existing and repeated IDs and respects remaining capacity', () => {
  const existing = Array.from({ length: 198 }, (_, index) => draft(`existing-${index}`));
  const drafts = [
    draft('existing-0'),
    draft('new-one'),
    draft('new-two'),
    draft('new-one'),
    draft('new-three'),
  ];
  assert.equal(getServiceDraftImportCount(existing, drafts), 2);
  assert.equal(getServiceDraftImportCount([...existing, draft('new-one')], drafts), 2);
  assert.equal(getServiceDraftImportCount([...existing, draft('new-one'), draft('new-two')], drafts), 1);
});

test('draft import does not add items when catalogue is full', () => {
  const existing = Array.from({ length: 200 }, (_, index) => draft(`existing-${index}`));
  const result = importServiceDraftsWithinLimit(existing, [draft('new-one')]);
  assert.equal(result.addedCount, 0);
  assert.equal(result.services.length, 200);
});

test('available-slot calculation fails closed for invalid counts', () => {
  assert.equal(getServiceCatalogAvailableSlots(199), 1);
  for (const count of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(getServiceCatalogAvailableSlots(count), 0);
  }
});

test('service ID generation avoids collisions with existing catalogue entries', () => {
  const existing = [draft('srv-fixed'), draft('srv-fixed-1')];
  const id = createUniqueServiceId(existing, () => 'fixed');
  assert.equal(id, 'srv-fixed-2');
  assert.equal(existing.some((service) => service.id === id), false);
});

test('service ID generation uses a new ID when the catalogue is empty', () => {
  const id = createUniqueServiceId([], () => 'new-id');
  assert.equal(id, 'srv-new-id');
});
