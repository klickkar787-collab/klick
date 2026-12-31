import test from 'node:test';
import assert from 'node:assert/strict';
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

test('unknown categories do not receive an unrelated stock image', () => {
  assert.equal(getServiceVisualUrl({ category: 'Unmapped Category' }), undefined);
});
