import { createUniqueId } from './uniqueId.ts';

export const MAX_OFFER_CATALOG_ITEMS = 100;

export function addOfferWithinLimit<T extends { id: string }>(
  current: T[],
  offerData: Omit<T, 'id'>,
  createSuffix?: () => string,
): { offers: T[]; added: T } {
  if (current.length >= MAX_OFFER_CATALOG_ITEMS) {
    throw new Error(`The offer catalogue is limited to ${MAX_OFFER_CATALOG_ITEMS} items.`);
  }

  const added = {
    ...offerData,
    id: createUniqueId('off', current, createSuffix),
  } as T;

  return { offers: [added, ...current], added };
}
