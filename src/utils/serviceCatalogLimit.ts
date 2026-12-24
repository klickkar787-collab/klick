export const MAX_SERVICE_CATALOG_ITEMS = 200;

export function getServiceCatalogAvailableSlots(currentCount: number): number {
  if (!Number.isSafeInteger(currentCount) || currentCount < 0) return 0;
  return Math.max(0, MAX_SERVICE_CATALOG_ITEMS - currentCount);
}
