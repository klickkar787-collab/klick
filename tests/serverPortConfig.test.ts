import assert from 'node:assert/strict';
import test from 'node:test';

import { parseServerPort } from '../src/server/serverPortConfig.ts';

test('server port accepts valid decimal TCP ports', () => {
  assert.equal(parseServerPort('3000'), 3000);
  assert.equal(parseServerPort(' 8080 '), 8080);
  assert.equal(parseServerPort('1'), 1);
  assert.equal(parseServerPort('65535'), 65535);
});

test('server port falls back for missing, malformed, or out-of-range values', () => {
  for (const value of [undefined, '', '   ', '3000abc', '3.5', '-1', '0', '65536', '999999999999999999999']) {
    assert.equal(parseServerPort(value), 3000, String(value));
  }
});
