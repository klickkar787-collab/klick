export interface MigrationChecksum {
  version: string;
  checksum: string;
}

export interface MigrationStateReport {
  pending: string[];
  checksumMismatches: string[];
  unknownApplied: string[];
}

export function inspectMigrationState(
  expected: MigrationChecksum[],
  applied: MigrationChecksum[],
): MigrationStateReport {
  const expectedByVersion = new Map(expected.map((item) => [item.version, item.checksum]));
  const appliedByVersion = new Map(applied.map((item) => [item.version, item.checksum]));

  const pending = expected
    .filter((item) => !appliedByVersion.has(item.version))
    .map((item) => item.version)
    .sort();

  const checksumMismatches = expected
    .filter((item) => {
      const actual = appliedByVersion.get(item.version);
      return actual !== undefined && actual !== item.checksum;
    })
    .map((item) => item.version)
    .sort();

  const unknownApplied = applied
    .filter((item) => !expectedByVersion.has(item.version))
    .map((item) => item.version)
    .sort();

  return { pending, checksumMismatches, unknownApplied };
}
