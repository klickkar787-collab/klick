import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeDatabaseSslMode, parseDatabasePoolMax } from '../src/server/databasePoolConfig.ts';

test('legacy PostgreSQL SSL aliases are normalized to explicit full verification', () => {
  for (const mode of ['prefer', 'require', 'verify-ca', ' PREFER ']) {
    const result = new URL(normalizeDatabaseSslMode(`postgresql://user:pass@db.example/app?sslmode=${encodeURIComponent(mode)}&application_name=klickkar`));
    assert.equal(result.searchParams.get('sslmode'), 'verify-full');
    assert.equal(result.searchParams.get('application_name'), 'klickkar');
  }
});

test('explicit PostgreSQL SSL modes and unrelated connection strings are preserved', () => {
  const verified = 'postgresql://user:pass@db.example/app?sslmode=verify-full';
  const disabled = 'postgresql://user:pass@db.example/app?sslmode=disable';
  const withoutMode = 'postgresql://user:pass@db.example/app';
  assert.equal(normalizeDatabaseSslMode(verified), verified);
  assert.equal(normalizeDatabaseSslMode(disabled), disabled);
  assert.equal(normalizeDatabaseSslMode(withoutMode), withoutMode);
  assert.equal(normalizeDatabaseSslMode('not-a-url'), 'not-a-url');
});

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
