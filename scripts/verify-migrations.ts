import 'dotenv/config';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { verifyNeonBranchTarget } from './databaseTarget.ts';
import { inspectMigrationState } from './migrationStatus.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(here, '../db/migrations');
const connectionString = process.env.DATABASE_URL_DIRECT || process.env.DATABASE_URL;

if (!connectionString) {
  console.error('Missing DATABASE_URL_DIRECT (preferred) or DATABASE_URL.');
  process.exit(1);
}

if (!process.env.KLICKKAR_EXPECTED_NEON_BRANCH_ID) {
  console.error('Missing KLICKKAR_EXPECTED_NEON_BRANCH_ID; refusing to inspect an unpinned database.');
  process.exit(1);
}

const pool = new Pool({
  connectionString,
  max: 1,
  connectionTimeoutMillis: 10_000,
  application_name: 'klickkar-migration-verifier',
});

async function main() {
  const files = (await readdir(migrationsDir))
    .filter((file) => /^\d{4}_[a-z0-9_]+\.sql$/i.test(file))
    .sort();

  if (files.length === 0) throw new Error('No numbered SQL migrations were found.');

  const expected = await Promise.all(files.map(async (file) => {
    const sql = await readFile(path.join(migrationsDir, file), 'utf8');
    return {
      version: file.replace(/\.sql$/i, ''),
      checksum: createHash('sha256').update(sql).digest('hex'),
    };
  }));

  const client = await pool.connect();
  try {
    await verifyNeonBranchTarget(client, 'Read-only migration verification');

    const table = await client.query<{ table_name: string | null }>(
      "SELECT to_regclass('schema_migrations')::text AS table_name",
    );
    if (!table.rows[0]?.table_name) {
      throw new Error('schema_migrations is absent from the active search_path; migration state cannot be verified.');
    }

    const result = await client.query<{ version: string; checksum: string }>(
      'SELECT version, checksum FROM schema_migrations ORDER BY version',
    );
    const report = inspectMigrationState(expected, result.rows);

    console.log(`Expected migrations: ${expected.length}`);
    console.log(`Recorded migrations: ${result.rows.length}`);
    console.log(`Pending: ${report.pending.length}`);
    console.log(`Checksum mismatches: ${report.checksumMismatches.length}`);
    console.log(`Unknown applied versions: ${report.unknownApplied.length}`);

    if (report.pending.length) console.error('Pending migrations:', report.pending.join(', '));
    if (report.checksumMismatches.length) console.error('Checksum mismatches:', report.checksumMismatches.join(', '));
    if (report.unknownApplied.length) console.error('Unknown applied versions:', report.unknownApplied.join(', '));

    if (report.pending.length || report.checksumMismatches.length || report.unknownApplied.length) {
      process.exitCode = 1;
      return;
    }

    console.log('Database migration state matches the repository. No database changes were made.');
  } finally {
    client.release();
  }
}

main()
  .catch((error) => {
    console.error('Read-only migration verification failed:', error instanceof Error ? error.message : 'Unknown error');
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
