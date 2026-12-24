export const MAX_SERVICE_CATALOG_ITEMS = 200;

export function getServiceCatalogAvailableSlots(currentCount: number): number {
  if (!Number.isSafeInteger(currentCount) || currentCount < 0) return 0;
  return Math.max(0, MAX_SERVICE_CATALOG_ITEMS - currentCount);
}

export function addServiceWithinLimit<T>(current: T[], service: T): T[] {
  if (getServiceCatalogAvailableSlots(current.length) < 1) {
    throw new Error('The service catalogue is limited to 200 items.');
  }
  return [service, ...current];
}

export type ImportableServiceDraft = {
  id: string;
  basePrice: number;
  priceOnRequest?: boolean;
  published?: boolean;
};

export function importServiceDraftsWithinLimit<T extends ImportableServiceDraft>(
  current: T[],
  drafts: T[],
): { services: T[]; addedCount: number } {
  const existingIds = new Set(current.map((service) => service.id));
  const uniqueDrafts = drafts.filter((service) => {
    if (existingIds.has(service.id)) return false;
    existingIds.add(service.id);
    return true;
  });
  const additions = uniqueDrafts
    .slice(0, getServiceCatalogAvailableSlots(current.length))
    .map((service) => ({
      ...service,
      basePrice: 0,
      priceOnRequest: true,
      published: false,
    }));
  return { services: [...additions, ...current], addedCount: additions.length };
}

let fallbackServiceIdCounter = 0;

function createServiceIdSuffix(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }

  fallbackServiceIdCounter += 1;
  return `${Date.now()}-${fallbackServiceIdCounter}`;
}

/** Generate a service ID that cannot collide with an ID already in the loaded catalogue. */
export function createUniqueServiceId(
  current: ReadonlyArray<{ id: string }>,
  createSuffix: () => string = createServiceIdSuffix,
): string {
  const existingIds = new Set(current.map((service) => service.id));
  let candidate = `srv-${createSuffix()}`;
  let collision = 0;

  while (existingIds.has(candidate)) {
    collision += 1;
    candidate = `srv-${createSuffix()}-${collision}`;
  }

  return candidate;
}
