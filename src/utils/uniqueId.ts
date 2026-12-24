let fallbackIdCounter = 0;

function createIdSuffix(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }

  fallbackIdCounter += 1;
  return `${Date.now()}-${fallbackIdCounter}`;
}

/** Generate a prefixed ID that does not collide with the supplied records. */
export function createUniqueId(
  prefix: string,
  existing: ReadonlyArray<{ id: string }>,
  createSuffix: () => string = createIdSuffix,
): string {
  const normalizedPrefix = prefix.trim();
  if (!/^[a-z][a-z0-9-]{0,15}$/i.test(normalizedPrefix)) {
    throw new Error('A valid ID prefix is required.');
  }

  const existingIds = new Set(existing.map((item) => item.id));
  const base = `${normalizedPrefix}-${createSuffix()}`;
  let candidate = base;
  let collision = 0;

  while (existingIds.has(candidate)) {
    collision += 1;
    candidate = `${base}-${collision}`;
  }

  return candidate;
}
