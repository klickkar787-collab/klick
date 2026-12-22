import assert from 'node:assert/strict';
import test from 'node:test';
import { hasCmsBundleChanged, serializeCmsBundle } from '../src/utils/cmsPersistence';

const initial = {
  services: [{ id: 'service-1', name: 'Gate Automation' }],
  offers: [],
  siteContent: { testimonials: [], clients: [] },
};

test('CMS serialization is stable for the same loaded snapshot', () => {
  assert.equal(serializeCmsBundle(initial), serializeCmsBundle(initial));
});

test('an unchanged server-loaded CMS snapshot does not require a save', () => {
  const loaded = serializeCmsBundle(initial);
  assert.equal(hasCmsBundleChanged(loaded, loaded), false);
});

test('a CMS edit or missing persisted snapshot requires a save', () => {
  const loaded = serializeCmsBundle(initial);
  const edited = serializeCmsBundle({ ...initial, offers: [{ id: 'offer-1' }] });
  assert.equal(hasCmsBundleChanged(edited, loaded), true);
  assert.equal(hasCmsBundleChanged(loaded, null), true);
});

test('CMS persistence detects nested site-content edits', () => {
  const loaded = serializeCmsBundle(initial);
  const edited = serializeCmsBundle({
    ...initial,
    siteContent: { ...initial.siteContent, testimonials: [{ id: 'testimonial-1', quote: 'Updated' }] },
  });
  assert.equal(hasCmsBundleChanged(edited, loaded), true);
});

test('CMS persistence detects service and offer ordering changes', () => {
  const first = serializeCmsBundle({
    services: [{ id: 'a' }, { id: 'b' }],
    offers: [{ id: 'offer-a' }, { id: 'offer-b' }],
    siteContent: {},
  });
  const reordered = serializeCmsBundle({
    services: [{ id: 'b' }, { id: 'a' }],
    offers: [{ id: 'offer-b' }, { id: 'offer-a' }],
    siteContent: {},
  });
  assert.equal(hasCmsBundleChanged(reordered, first), true);
});

test('CMS serializer preserves the complete bundle envelope for API persistence', () => {
  const serialized = serializeCmsBundle(initial);
  assert.deepEqual(JSON.parse(serialized), { bundle: initial });
});
