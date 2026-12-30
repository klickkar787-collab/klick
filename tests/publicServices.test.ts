import assert from 'node:assert/strict';
import test from 'node:test';

import { getPublicBookableServices, resolveBookableServiceId } from '../src/utils/publicServices.ts';

const services = [
  { id: 'published-a', published: true },
  { id: 'legacy-visible' },
  { id: 'unpublished', published: false },
  { id: 'published-b', published: true },
] as const;

test('public booking catalogue excludes unpublished services while retaining legacy entries', () => {
  assert.deepEqual(
    getPublicBookableServices(services).map((service) => service.id),
    ['published-a', 'legacy-visible', 'published-b'],
  );
});

test('booking selection prioritizes an available preselected service', () => {
  assert.equal(resolveBookableServiceId(services, 'published-b', 'published-a'), 'published-b');
});

test('booking selection keeps the current service when the preselection is unavailable', () => {
  assert.equal(resolveBookableServiceId(services, 'unpublished', 'legacy-visible'), 'legacy-visible');
});

test('booking selection falls back to the first public service when both selections are unavailable', () => {
  assert.equal(resolveBookableServiceId(services, 'unpublished', 'missing'), 'published-a');
});

test('booking selection uses general enquiry when no public services exist', () => {
  assert.equal(resolveBookableServiceId([{ id: 'hidden', published: false }], 'hidden', 'hidden'), 'general');
});
