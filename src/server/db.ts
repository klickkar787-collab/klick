import 'dotenv/config';
import { Pool } from 'pg';
import { normalizeDatabaseSslMode, parseDatabasePoolMax } from './databasePoolConfig.ts';

const configuredConnectionString = process.env.DATABASE_URL;
const connectionString = configuredConnectionString
  ? normalizeDatabaseSslMode(configuredConnectionString)
  : undefined;

export const databaseConfigured = Boolean(connectionString);

export const pool = connectionString
  ? new Pool({
      connectionString,
      max: parseDatabasePoolMax(process.env.DB_POOL_MAX),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      application_name: 'klickkar-web',
    })
  : null;

export async function checkDatabaseConnection(): Promise<boolean> {
  if (!pool) return false;
  const client = await pool.connect();
  try {
    await client.query('SELECT 1');
    return true;
  } finally {
    client.release();
  }
}
