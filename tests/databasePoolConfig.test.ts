import assert from 'node:assert/strict';
import test from 'node:test';
import { parseDatabasePoolMax } from '../src/server/databasePoolConfig.ts';

test('database pool size uses the safe default for missing or malformed configuration', () => {
  for (const value of [undefined, '', ' ', 'abc', '5workers', '2.5', '-1', '0', '21', '999999999999999999999']) {
    assert.equal(parseDatabasePoolMax(value), 5, `Expected ${String(value)} to use the default`);
  }
});

test('database pool size accepts positive whole numbers within the configured bound', () => {
  assert.equal(parseDatabasePoolMax('1'), 1);
  assert.equal(parseDatabasePoolMax('5'), 5);
  assert.equal(parseDatabasePoolMax(' 20 '), 20);
});
