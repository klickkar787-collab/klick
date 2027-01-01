import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectMigrationState } from '../scripts/migrationStatus.ts';

test('migration verifier reports a fully aligned schema', () => {
  const expected = [
    { version: '0001_initial_schema', checksum: 'a' },
    { version: '0002_property_listings', checksum: 'b' },
  ];
  assert.deepEqual(inspectMigrationState(expected, expected), {
    pending: [],
    checksumMismatches: [],
    unknownApplied: [],
  });
});

test('migration verifier identifies pending versions', () => {
  const expected = [
    { version: '0001_initial_schema', checksum: 'a' },
    { version: '0002_property_listings', checksum: 'b' },
  ];
  assert.deepEqual(inspectMigrationState(expected, [expected[0]]), {
    pending: ['0002_property_listings'],
    checksumMismatches: [],
    unknownApplied: [],
  });
});

test('migration verifier detects edited applied migrations', () => {
  assert.deepEqual(
    inspectMigrationState(
      [{ version: '0001_initial_schema', checksum: 'new' }],
      [{ version: '0001_initial_schema', checksum: 'old' }],
    ),
    { pending: [], checksumMismatches: ['0001_initial_schema'], unknownApplied: [] },
  );
});

test('migration verifier detects applied versions absent from the repository', () => {
  assert.deepEqual(
    inspectMigrationState(
      [{ version: '0001_initial_schema', checksum: 'a' }],
      [
        { version: '0001_initial_schema', checksum: 'a' },
        { version: '9999_removed_migration', checksum: 'z' },
      ],
    ),
    { pending: [], checksumMismatches: [], unknownApplied: ['9999_removed_migration'] },
  );
});

test('migration verifier reports all three drift categories together', () => {
  assert.deepEqual(
    inspectMigrationState(
      [
        { version: '0001_initial_schema', checksum: 'new' },
        { version: '0002_property_listings', checksum: 'b' },
      ],
      [
        { version: '0001_initial_schema', checksum: 'old' },
        { version: '9999_removed_migration', checksum: 'z' },
      ],
    ),
    {
      pending: ['0002_property_listings'],
      checksumMismatches: ['0001_initial_schema'],
      unknownApplied: ['9999_removed_migration'],
    },
  );
});
