const DEFAULT_DATABASE_POOL_MAX = 5;
const MAX_DATABASE_POOL_MAX = 20;

const LEGACY_SSL_MODE_ALIASES = new Set(['prefer', 'require', 'verify-ca']);

/**
 * Make the current PostgreSQL SSL verification behavior explicit.
 * pg-connection-string currently treats these legacy modes as verify-full;
 * spelling that out avoids a future major-version behavior change.
 */
export function normalizeDatabaseSslMode(connectionString: string): string {
  try {
    const parsed = new URL(connectionString);
    const sslMode = parsed.searchParams.get('sslmode')?.trim().toLowerCase();
    if (sslMode && LEGACY_SSL_MODE_ALIASES.has(sslMode)) {
      parsed.searchParams.set('sslmode', 'verify-full');
      return parsed.toString();
    }
  } catch {
    // Leave malformed connection strings untouched for pg to reject normally.
  }

  return connectionString;
}

/**
 * Parse the PostgreSQL pool size from deployment configuration.
 * Invalid values fall back to the conservative default instead of reaching pg.Pool.
 */
export function parseDatabasePoolMax(value: string | undefined): number {
  const normalized = value?.trim() ?? '';
  if (!/^[0-9]+$/.test(normalized)) return DEFAULT_DATABASE_POOL_MAX;

  const parsed = Number(normalized);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_DATABASE_POOL_MAX) {
    return DEFAULT_DATABASE_POOL_MAX;
  }

  return parsed;
}
