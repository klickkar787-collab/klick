import assert from 'node:assert/strict';
import test from 'node:test';

import { addOfferWithinLimit, MAX_OFFER_CATALOG_ITEMS } from '../src/utils/offerCatalogLimit.ts';

type Offer = { id: string; code: string; active: boolean };
const offer = (id: string): Offer => ({ id, code: id.toUpperCase(), active: true });

test('offer catalogue accepts the final available slot', () => {
  const current = Array.from({ length: MAX_OFFER_CATALOG_ITEMS - 1 }, (_, index) => offer(`existing-${index}`));
  const result = addOfferWithinLimit(current, { code: 'LAST', active: true }, () => 'last');
  assert.equal(result.offers.length, MAX_OFFER_CATALOG_ITEMS);
  assert.equal(result.added.id, 'off-last');
  assert.equal(current.length, MAX_OFFER_CATALOG_ITEMS - 1);
});

test('offer catalogue rejects additions at its configured limit', () => {
  const current = Array.from({ length: MAX_OFFER_CATALOG_ITEMS }, (_, index) => offer(`existing-${index}`));
  assert.throws(
    () => addOfferWithinLimit(current, { code: 'OVER', active: true }, () => 'over'),
    /limited to 100 items/,
  );
  assert.equal(current.length, MAX_OFFER_CATALOG_ITEMS);
});

test('offer creation avoids collisions with existing IDs', () => {
  const current = [offer('off-fixed'), offer('off-fixed-1')];
  const result = addOfferWithinLimit(current, { code: 'NEW', active: true }, () => 'fixed');
  assert.equal(result.added.id, 'off-fixed-2');
  assert.equal(result.offers[0].id, result.added.id);
});
