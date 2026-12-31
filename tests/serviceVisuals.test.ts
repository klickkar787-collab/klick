import test from 'node:test';
import assert from 'node:assert/strict';
import { HOME_SERVICE_DRAFTS } from '../src/data/draftServiceCatalog.ts';
import { getServiceVisualUrl } from '../src/utils/serviceVisuals.ts';

test('service visual keeps an explicitly configured CMS image', () => {
  const image = 'https://cdn.example.test/custom-service.jpg';
  assert.equal(getServiceVisualUrl({ category: 'Fabrication', name: 'Carpenter Work', imageUrl: image }), image);
});

test('service visual supplies category-matched defaults for the public catalogue', () => {
  assert.match(getServiceVisualUrl({ category: 'Prefabrication' }) ?? '', /1587293852726/);
  assert.match(getServiceVisualUrl({ category: 'Automation' }) ?? '', /1558002038/);
  assert.match(getServiceVisualUrl({ category: 'Security' }) ?? '', /1557597774/);
  assert.match(getServiceVisualUrl({ category: 'AC Services' }) ?? '', /1581578731548/);
  assert.match(getServiceVisualUrl({ category: 'Construction' }) ?? '', /1503387762/);
  assert.match(getServiceVisualUrl({ category: 'KlickKar Property' }) ?? '', /1486406146926/);
});

test('service-specific visuals distinguish common maintenance requirements', () => {
  assert.match(getServiceVisualUrl({ category: 'AC Services', name: 'Split AC Cleaning' }) ?? '', /1792799881226/);
  assert.match(getServiceVisualUrl({ category: 'Maintenance', name: 'Plumber' }) ?? '', /1676210133055/);
  assert.match(getServiceVisualUrl({ category: 'Maintenance', name: 'Electrical Work' }) ?? '', /1741388222137/);
  assert.match(getServiceVisualUrl({ category: 'Maintenance', name: 'Carpenter Work' }) ?? '', /1769430838012/);
  assert.match(getServiceVisualUrl({ category: 'Maintenance', name: 'Sofa & Upholstery Cleaning' }) ?? '', /1686178827149/);
  assert.match(getServiceVisualUrl({ category: 'Maintenance', name: 'Kitchen Deep Cleaning' }) ?? '', /1642505172378/);
  assert.match(getServiceVisualUrl({ category: 'Maintenance', name: 'Bathroom Deep Cleaning' }) ?? '', /1642505172378/);
});

test('all 55 home-service drafts resolve to HTTPS visuals and remain unpublished Price on Request entries', () => {
  assert.equal(HOME_SERVICE_DRAFTS.length, 55);
  for (const service of HOME_SERVICE_DRAFTS) {
    const imageUrl = getServiceVisualUrl(service);
    assert.ok(imageUrl?.startsWith('https://'), `${service.name} must have an HTTPS image fallback`);
    assert.equal(service.published, false, `${service.name} must remain unpublished`);
    assert.equal(service.priceOnRequest, true, `${service.name} must remain Price on Request`);
  }
});

test('unknown categories do not receive an unrelated stock image', () => {
  assert.equal(getServiceVisualUrl({ category: 'Unmapped Category' }), undefined);
});
