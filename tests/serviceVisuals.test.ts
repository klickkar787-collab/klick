import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HOME_SERVICE_DRAFTS } from '../src/data/draftServiceCatalog.ts';
import { getServiceVisualUrl } from '../src/utils/serviceVisuals.ts';

const localVisual = (name: string) => new URL('../public/assets/services/' + name, import.meta.url);

test('service visual keeps an explicitly configured CMS image', () => {
  const image = 'https://cdn.example.test/custom-service.jpg';
  assert.equal(getServiceVisualUrl({ category: 'Fabrication', name: 'Carpenter Work', imageUrl: image }), image);
});

test('service-specific product groups use original theme-matched SVG illustrations', () => {
  assert.equal(getServiceVisualUrl({ category: 'Prefabrication', name: 'Porta Cabin' }), '/assets/services/prefabricated-cabin.svg');
  assert.equal(getServiceVisualUrl({ category: 'Prefabrication', name: 'Guard Cabin' }), '/assets/services/prefabricated-cabin.svg');
  assert.equal(getServiceVisualUrl({ category: 'Prefabrication', name: 'Portable Office' }), '/assets/services/prefabricated-cabin.svg');
  assert.equal(getServiceVisualUrl({ category: 'Prefabrication', name: 'Portable Toilet' }), '/assets/services/portable-toilet.svg');
  assert.equal(getServiceVisualUrl({ category: 'Fabrication', name: 'Main Gate' }), '/assets/services/metal-fabrication.svg');
  assert.equal(getServiceVisualUrl({ category: 'Fabrication', name: 'Balcony Grills' }), '/assets/services/metal-fabrication.svg');
  assert.equal(getServiceVisualUrl({ category: 'Fabrication', name: 'Metal Structure' }), '/assets/services/metal-fabrication.svg');
  assert.equal(getServiceVisualUrl({ category: 'Automation', name: 'Sliding Gate Motor' }), '/assets/services/gate-automation.svg');
  assert.equal(getServiceVisualUrl({ category: 'Automation', name: 'Shutter Motor' }), '/assets/services/gate-automation.svg');
  assert.equal(getServiceVisualUrl({ category: 'Automation', name: 'Boom Barriers' }), '/assets/services/gate-automation.svg');
  assert.equal(getServiceVisualUrl({ category: 'Automation', name: 'Smart Home Automation' }), '/assets/services/smart-home-automation.svg');
  assert.equal(getServiceVisualUrl({ category: 'Security', name: 'Biometric & RFID Access Control' }), '/assets/services/access-control-security.svg');
  assert.equal(getServiceVisualUrl({ category: 'Security', name: 'Video Door Phone' }), '/assets/services/access-control-security.svg');
  assert.equal(getServiceVisualUrl({ category: 'Security', name: 'CCTV Installation & Repair' }), '/assets/services/cctv-security.svg');
});

test('original SVG artwork uses the shared KlickKar navy, blue and sky palette', () => {
  const artwork = [
    'home-appliance-repair.svg', 'water-tank-cleaning.svg', 'pest-control.svg',
    'cctv-security.svg', 'renovation-painting.svg', 'civil-construction.svg',
    'prefabricated-cabin.svg', 'portable-toilet.svg', 'metal-fabrication.svg',
    'gate-automation.svg', 'smart-home-automation.svg', 'access-control-security.svg',
  ];
  for (const name of artwork) {
    const svg = readFileSync(localVisual(name), 'utf8');
    assert.match(svg, /#0f172a|#1e293b|#334155|#1e40af/, name + ' includes navy/charcoal structure');
    assert.match(svg, /#2563eb|#1d4ed8/, name + ' includes KlickKar blue');
    assert.match(svg, /#38bdf8|#0ea5e9|#93c5fd|#bfdbfe|#bae6fd|#60a5fa/, name + ' includes sky-blue accents');
    assert.doesNotMatch(svg, /#166534|#10b981|#fda4af|#c2410c/, name + ' avoids non-theme colour blocks');
  }
});

test('service visual supplies category-matched defaults for the public catalogue', () => {
  assert.equal(getServiceVisualUrl({ category: 'Prefabrication' }), '/assets/services/prefabricated-cabin.svg');
  assert.equal(getServiceVisualUrl({ category: 'Fabrication' }), '/assets/services/metal-fabrication.svg');
  assert.equal(getServiceVisualUrl({ category: 'Automation' }), '/assets/services/gate-automation.svg');
  assert.equal(getServiceVisualUrl({ category: 'Security' }), '/assets/services/cctv-security.svg');
  assert.match(getServiceVisualUrl({ category: 'AC Services' }) || '', /1581578731548/);
  assert.equal(getServiceVisualUrl({ category: 'Renovation' }), '/assets/services/renovation-painting.svg');
  assert.equal(getServiceVisualUrl({ category: 'Construction' }), '/assets/services/civil-construction.svg');
});

test('service-specific visuals use original illustrations for uncovered service families', () => {
  assert.equal(getServiceVisualUrl({ category: 'Maintenance', name: 'Home Water Tank Cleaning' }), '/assets/services/water-tank-cleaning.svg');
  assert.equal(getServiceVisualUrl({ category: 'Maintenance', name: 'Geyser Repair' }), '/assets/services/home-appliance-repair.svg');
  assert.equal(getServiceVisualUrl({ category: 'Maintenance', name: 'Pest Control' }), '/assets/services/pest-control.svg');
  assert.equal(getServiceVisualUrl({ category: 'Renovation', name: 'House Paint' }), '/assets/services/renovation-painting.svg');
  assert.equal(getServiceVisualUrl({ category: 'Construction', name: 'Masonry Work' }), '/assets/services/civil-construction.svg');
});

test('service-specific visuals distinguish common maintenance requirements', () => {
  assert.match(getServiceVisualUrl({ category: 'AC Services', name: 'Split AC Cleaning' }) || '', /1792799881226/);
  assert.match(getServiceVisualUrl({ category: 'Maintenance', name: 'Plumber' }) || '', /1676210133055/);
  assert.match(getServiceVisualUrl({ category: 'Maintenance', name: 'Electrical Work' }) || '', /1741388222137/);
  assert.match(getServiceVisualUrl({ category: 'Maintenance', name: 'Carpenter Work' }) || '', /1769430838012/);
  assert.match(getServiceVisualUrl({ category: 'Maintenance', name: 'Sofa & Upholstery Cleaning' }) || '', /1686178827149/);
  assert.match(getServiceVisualUrl({ category: 'Maintenance', name: 'Kitchen Deep Cleaning' }) || '', /1642505172378/);
  assert.match(getServiceVisualUrl({ category: 'Maintenance', name: 'Bathroom Deep Cleaning' }) || '', /1642505172378/);
});

test('all 55 home-service drafts resolve to HTTPS or site-hosted visuals and remain unpublished Price on Request entries', () => {
  assert.equal(HOME_SERVICE_DRAFTS.length, 55);
  for (const service of HOME_SERVICE_DRAFTS) {
    const imageUrl = getServiceVisualUrl(service);
    assert.ok(
      imageUrl && (imageUrl.startsWith('https://') || imageUrl.startsWith('/assets/services/')),
      service.name + ' must have a valid image fallback',
    );
    assert.equal(service.published, false, service.name + ' must remain unpublished');
    assert.equal(service.priceOnRequest, true, service.name + ' must remain Price on Request');
  }
});

test('unknown categories do not receive an unrelated stock image', () => {
  assert.equal(getServiceVisualUrl({ category: 'Unmapped Category' }), undefined);
});

test('service category badges use semantically matched icons in the KlickKar palette', () => {
  const source = readFileSync(new URL('../src/components/public/ServicesSection.tsx', import.meta.url), 'utf8');
  assert.match(source, /case 'ac services':\s*return <Snowflake className="w-5 h-5 text-sky-600"/);
  assert.match(source, /case 'fabrication':\s*return <Hammer className="w-5 h-5 text-blue-600"/);
  assert.match(source, /case 'maintenance':\s*return <Wrench className="w-5 h-5 text-sky-700"/);
  assert.match(source, /case 'renovation':\s*return <Paintbrush className="w-5 h-5 text-blue-600"/);
});
