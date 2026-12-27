import { createUniqueId } from './uniqueId.ts';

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

function getUniqueServiceDrafts<T extends { id: string }>(
  current: ReadonlyArray<{ id: string }>,
  drafts: ReadonlyArray<T>,
): T[] {
  const existingIds = new Set(current.map((service) => service.id));
  return drafts.filter((service) => {
    if (existingIds.has(service.id)) return false;
    existingIds.add(service.id);
    return true;
  });
}

export function getServiceDraftImportCount(
  current: ReadonlyArray<{ id: string }>,
  drafts: ReadonlyArray<{ id: string }>,
): number {
  return getUniqueServiceDrafts(current, drafts)
    .slice(0, getServiceCatalogAvailableSlots(current.length)).length;
}

export function importServiceDraftsWithinLimit<T extends ImportableServiceDraft>(
  current: T[],
  drafts: T[],
): { services: T[]; addedCount: number } {
  const additions = getUniqueServiceDrafts(current, drafts)
    .slice(0, getServiceCatalogAvailableSlots(current.length))
    .map((service) => ({
      ...service,
      basePrice: 0,
      priceOnRequest: true,
      published: false,
    }));
  return { services: [...additions, ...current], addedCount: additions.length };
}

/** Generate a service ID that cannot collide with an ID already in the loaded catalogue. */
export function createUniqueServiceId(
  current: ReadonlyArray<{ id: string }>,
  createSuffix?: () => string,
): string {
  return createUniqueId('srv', current, createSuffix);
}
