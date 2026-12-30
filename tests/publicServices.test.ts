import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

import { findLeadConversionService, getPublicBookableServices, resolveBookableServiceId } from '../src/utils/publicServices.ts';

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

test('lead conversion matches only public services and prefers an exact service name', () => {
  const catalogue = [
    { id: 'draft-exact', name: 'Sliding Gate Motor', category: 'Automation', published: false },
    { id: 'public-category-match', name: 'Gate Fabrication', category: 'Sliding Gate Motor', published: true },
    { id: 'public-exact', name: 'Sliding Gate Motor', category: 'Automation', published: true },
  ];
  assert.equal(findLeadConversionService(catalogue, 'Sliding Gate Motor')?.id, 'public-exact');
  assert.equal(findLeadConversionService(catalogue, 'Gate Fabrication')?.id, 'public-category-match');
  assert.equal(findLeadConversionService(catalogue, 'unconfigured') , undefined);
});


test('visual refresh layers 3D styling onto existing hero and service content', () => {
  const hero = readFileSync(new URL('../src/components/public/Hero.tsx', import.meta.url), 'utf8');
  const servicesSection = readFileSync(new URL('../src/components/public/ServicesSection.tsx', import.meta.url), 'utf8');
  const styles = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');

  assert.match(hero, /siteContent\?\.heroHeadline/);
  assert.match(hero, /ASSETS\.mascotTools/);
  assert.match(hero, /kk-hero-feature-card/);
  assert.match(servicesSection, /service\.description/);
  assert.match(servicesSection, /service\.imageUrl/);
  assert.match(servicesSection, /kk-service-card/);
  assert.match(styles, /prefers-reduced-motion: reduce/);
  assert.match(styles, /@media \(hover: hover\) and \(pointer: fine\)/);
});
