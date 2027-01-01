import assert from 'node:assert/strict';
import test from 'node:test';
import type { PropertyListing } from '../src/types';
import { sortPropertyListings, type PropertySortOrder } from '../src/utils/propertySorting';

const property = (
  id: string,
  title: string,
  askingPrice: number | null,
  createdAt?: string,
): PropertyListing => ({
  id,
  title,
  category: 'Residential Property',
  location: 'Noida',
  plotArea: '',
  builtUpArea: '',
  askingPrice,
  availability: 'Available for Sale',
  imageUrl: '',
  additionalImages: [],
  description: '',
  features: [],
  isSample: false,
  isPublished: true,
  ...(createdAt ? { createdAt } : {}),
});

test('default property order returns a copy without changing the source array', () => {
  const listings = [property('b', 'Second', 20), property('a', 'First', 10)];
  const result = sortPropertyListings(listings, 'default');

  assert.deepEqual(result.map((item) => item.id), ['b', 'a']);
  assert.notEqual(result, listings);
  assert.deepEqual(listings.map((item) => item.id), ['b', 'a']);
});

test('price ascending and descending put Price on Request values last', () => {
  const listings = [
    property('request', 'Price on Request', null),
    property('high', 'Higher price', 900),
    property('zero', 'Unpriced zero', 0),
    property('low', 'Lower price', 100),
    property('invalid', 'Invalid price', Number.NaN),
  ];

  assert.deepEqual(
    sortPropertyListings(listings, 'price-low-high').map((item) => item.id),
    ['low', 'high', 'request', 'zero', 'invalid'],
  );
  assert.deepEqual(
    sortPropertyListings(listings, 'price-high-low').map((item) => item.id),
    ['high', 'low', 'request', 'zero', 'invalid'],
  );
});

test('newest sorting puts missing and invalid dates last and keeps ties stable', () => {
  const listings = [
    property('unknown', 'Unknown date', 10),
    property('older', 'Older', 10, '2026-01-01T00:00:00Z'),
    property('newer-a', 'Newer A', 10, '2026-12-01T00:00:00Z'),
    property('newer-b', 'Newer B', 10, '2026-12-01T00:00:00Z'),
    { ...property('invalid', 'Invalid date', 10), createdAt: 'not-a-date' },
  ];

  assert.deepEqual(
    sortPropertyListings(listings, 'newest').map((item) => item.id),
    ['newer-a', 'newer-b', 'older', 'unknown', 'invalid'],
  );
});

test('title sorting is case-insensitive, natural-number aware and stable for ties', () => {
  const listings = [
    property('ten', 'Plot 10', 10),
    property('beta', 'beta plot', 10),
    property('two', 'Plot 2', 10),
    property('alpha', 'Alpha plot', 10),
    property('beta-two', 'Beta Plot', 10),
  ];

  assert.deepEqual(
    sortPropertyListings(listings, 'title-a-z').map((item) => item.id),
    ['alpha', 'beta', 'beta-two', 'two', 'ten'],
  );
});

test('all supported sort modes return every listing exactly once', () => {
  const listings = [property('a', 'A', 100), property('b', 'B', null), property('c', 'C', 50)];
  const modes: PropertySortOrder[] = ['default', 'newest', 'price-low-high', 'price-high-low', 'title-a-z'];

  for (const mode of modes) {
    const result = sortPropertyListings(listings, mode);
    assert.equal(result.length, listings.length, mode);
    assert.deepEqual(new Set(result.map((item) => item.id)), new Set(['a', 'b', 'c']), mode);
  }
});
