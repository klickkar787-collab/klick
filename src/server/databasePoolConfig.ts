const DEFAULT_DATABASE_POOL_MAX = 5;
const MAX_DATABASE_POOL_MAX = 20;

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
