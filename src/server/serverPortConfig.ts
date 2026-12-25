const DEFAULT_SERVER_PORT = 3000;
const MIN_SERVER_PORT = 1;
const MAX_SERVER_PORT = 65_535;

/** Accept only a complete decimal TCP port; malformed values use the safe default. */
export function parseServerPort(value: string | undefined): number {
  const normalized = value?.trim() ?? '';
  if (!/^[0-9]+$/.test(normalized)) return DEFAULT_SERVER_PORT;

  const parsed = Number(normalized);
  if (!Number.isSafeInteger(parsed) || parsed < MIN_SERVER_PORT || parsed > MAX_SERVER_PORT) {
    return DEFAULT_SERVER_PORT;
  }

  return parsed;
}
