import assert from 'node:assert/strict';
import test from 'node:test';

import { createUniqueId } from '../src/utils/uniqueId.ts';

test('unique IDs preserve the requested prefix and avoid existing IDs', () => {
  const existing = [{ id: 'off-fixed' }, { id: 'off-fixed-1' }];
  const id = createUniqueId('off', existing, () => 'fixed');
  assert.equal(id, 'off-fixed-2');
  assert.equal(existing.some((item) => item.id === id), false);
});

test('unique IDs can be generated for an empty collection', () => {
  assert.equal(createUniqueId('srv', [], () => 'fresh'), 'srv-fresh');
});

test('unique IDs reject invalid prefixes', () => {
  assert.throws(() => createUniqueId('../off', [], () => 'bad'), /valid ID prefix/);
});
