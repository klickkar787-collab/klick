import test from 'node:test';
import assert from 'node:assert/strict';
import { getServicePageContent } from '../src/utils/servicePageContent.ts';
import type { ServiceItem } from '../src/types';

const service = (category: string, overrides: Partial<ServiceItem> = {}): ServiceItem => ({
  id: 'test-service', name: 'Example Service', category, hsnSac: '', description: '', basePrice: 0,
  unit: 'per project', imageUrl: '', features: [], itemType: 'service', priceOnRequest: true,
  published: false, ...overrides,
});

test('service page content supplies scope, benefits, inclusions, exclusions, process and FAQs', () => {
  const content = getServicePageContent(service('Fabrication'));
  assert.ok(content.description.includes('Example Service'));
  for (const key of ['features', 'benefits', 'included', 'excluded', 'process', 'faqs'] as const) {
    assert.ok(content[key].length >= 3, key);
    assert.ok(content[key].every((entry) => entry.trim().length > 0), key);
  }
});

test('service page content uses explicit approved CMS content over defaults', () => {
  const content = getServicePageContent(service('Security', {
    description: 'Approved service description.',
    features: ['Approved feature'],
    benefits: ['Approved benefit'],
    included: ['Approved inclusion'],
    excluded: ['Approved exclusion'],
    process: ['Approved process'],
    faqs: ['Approved FAQ'],
  }));
  assert.equal(content.description, 'Approved service description.');
  assert.deepEqual(content.features, ['Approved feature']);
  assert.deepEqual(content.benefits, ['Approved benefit']);
  assert.deepEqual(content.included, ['Approved inclusion']);
  assert.deepEqual(content.excluded, ['Approved exclusion']);
  assert.deepEqual(content.process, ['Approved process']);
  assert.deepEqual(content.faqs, ['Approved FAQ']);
});

test('category content stays relevant for distinct service families', () => {
  assert.match(getServicePageContent(service('AC Services')).features.join(' '), /AC|unit/i);
  assert.match(getServicePageContent(service('Prefabrication')).features.join(' '), /cabin|unit|layout/i);
  assert.match(getServicePageContent(service('Automation')).features.join(' '), /gate|shutter|system/i);
  assert.match(getServicePageContent(service('Construction')).features.join(' '), /site|project|drawing/i);
});
