import 'dotenv/config';
import { Pool } from 'pg';
import { hashPassword } from '../src/server/authCrypto.ts';
import { verifyNeonBranchTarget } from './databaseTarget.ts';

const connectionString = process.env.DATABASE_URL_DIRECT || process.env.DATABASE_URL;
const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
const name = process.env.BOOTSTRAP_ADMIN_NAME?.trim() || 'KlickKar Administrator';

if (!connectionString || !email || !password) {
  console.error('Set DATABASE_URL_DIRECT (or DATABASE_URL), BOOTSTRAP_ADMIN_EMAIL, and BOOTSTRAP_ADMIN_PASSWORD.');
  throw new Error('Missing database connection or bootstrap admin credentials.');
}
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12 || password.length > 256) {
  throw new Error('Admin email or password does not meet the required format.');
}

const databaseUrl = connectionString as string;
const adminEmail = email as string;
const adminPassword = password as string;
const pool = new Pool({ connectionString: databaseUrl, max: 1, connectionTimeoutMillis: 10_000 });

async function main() {
  const client = await pool.connect();
  try {
    await verifyNeonBranchTarget(client, 'Admin bootstrap');
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('klickkar_admin_bootstrap'))");
    const existing = await client.query("SELECT id FROM user_accounts WHERE role = 'admin' LIMIT 1");
    if (existing.rowCount) {
      throw new Error('An admin account already exists. Bootstrap is one-time and will not modify it.');
    }

    const passwordHash = await hashPassword(adminPassword);
    await client.query(
      `INSERT INTO user_accounts (email, email_normalized, full_name, role, status, password_hash)
       VALUES ($1, $1, $2, 'admin', 'active', $3)`,
      [adminEmail, name, passwordHash],
    );
    await client.query('COMMIT');
    console.log('Initial development admin account created.');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : 'Admin bootstrap failed.');
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
