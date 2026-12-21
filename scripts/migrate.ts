import 'dotenv/config';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { verifyNeonBranchTarget } from './databaseTarget.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(here, '../db/migrations');
const connectionString = process.env.DATABASE_URL_DIRECT || process.env.DATABASE_URL;

if (!connectionString) {
  console.error('Missing DATABASE_URL_DIRECT (preferred) or DATABASE_URL.');
  process.exit(1);
}

const pool = new Pool({
  connectionString,
  max: 1,
  connectionTimeoutMillis: 10_000,
  application_name: 'klickkar-schema-migrator',
});

async function main() {
  const files = (await readdir(migrationsDir))
    .filter((file) => /^\d{4}_[a-z0-9_]+\.sql$/i.test(file))
    .sort();

  if (files.length === 0) throw new Error('No numbered SQL migrations were found.');

  const client = await pool.connect();
  try {
    await verifyNeonBranchTarget(client, 'Database migrations');
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('klickkar_schema_migrations'))");
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version text PRIMARY KEY,
        checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    let appliedCount = 0;
    for (const file of files) {
      const version = file.replace(/\.sql$/i, '');
      const sql = await readFile(path.join(migrationsDir, file), 'utf8');
      const checksum = createHash('sha256').update(sql).digest('hex');
      const existing = await client.query(
        'SELECT checksum FROM schema_migrations WHERE version = $1',
        [version],
      );

      if (existing.rowCount) {
        if (existing.rows[0].checksum !== checksum) {
          throw new Error(`Migration checksum mismatch for ${version}. Do not edit an applied migration; create a new migration instead.`);
        }
        console.log(`Migration ${version} already applied.`);
        continue;
      }

      await client.query(sql);
      await client.query(
        'INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)',
        [version, checksum],
      );
      appliedCount += 1;
      console.log(`Migration ${version} applied.`);
    }

    await client.query('COMMIT');
    console.log(appliedCount ? `Applied ${appliedCount} migration(s) successfully.` : 'Database schema is already up to date.');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

main()
  .catch((error) => {
    console.error('Database migration failed:', error instanceof Error ? error.message : 'Unknown error');
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
