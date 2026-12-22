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
