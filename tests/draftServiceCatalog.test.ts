import assert from 'node:assert/strict';
import test from 'node:test';

import { HOME_SERVICE_DRAFTS } from '../src/data/draftServiceCatalog.ts';

test('home service import catalogue contains 41 unique unpublished Price on Request drafts', () => {
  assert.equal(HOME_SERVICE_DRAFTS.length, 41);
  assert.equal(new Set(HOME_SERVICE_DRAFTS.map((service) => service.id)).size, 41);

  for (const service of HOME_SERVICE_DRAFTS) {
    assert.equal(service.published, false, `${service.id} must remain unpublished`);
    assert.equal(service.priceOnRequest, true, `${service.id} must use Price on Request`);
    assert.equal(service.basePrice, 0, `${service.id} must not carry an unapproved price`);
    assert.equal(service.hsnSac, '', `${service.id} must not carry an unverified HSN/SAC code`);
    assert.equal(service.imageUrl, '', `${service.id} must not use an unapproved stock image`);
  }
});


test('draft service categories follow the approved KlickKar service navigation', () => {
  const allowedCategories = new Set([
    'AC Services',
    'Maintenance',
    'Renovation',
    'Construction',
    'Security',
  ]);

  for (const service of HOME_SERVICE_DRAFTS) {
    assert.ok(
      allowedCategories.has(service.category),
      `${service.id} uses an unapproved navigation category: ${service.category}`,
    );
  }

  assert.equal(HOME_SERVICE_DRAFTS.find((service) => service.id === 'srv-cctv-repair')?.category, 'Security');
  assert.equal(HOME_SERVICE_DRAFTS.find((service) => service.id === 'srv-civil-work')?.category, 'Construction');
  assert.equal(HOME_SERVICE_DRAFTS.find((service) => service.id === 'srv-false-ceiling')?.category, 'Renovation');
});
