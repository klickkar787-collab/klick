import type { PropertyListing } from '../types';

export type PropertySortOrder =
  | 'default'
  | 'newest'
  | 'price-low-high'
  | 'price-high-low'
  | 'title-a-z';

type SortableProperty = Pick<PropertyListing, 'title' | 'askingPrice' | 'createdAt'>;

function comparablePrice(value: number | null): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

function comparableDate(value: string | undefined): number | null {
  if (!value) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

/**
 * Sorts a copy of the supplied published listings.
 * Missing/invalid price and date values stay after comparable values, and
 * original order is retained for equal or unavailable sort keys.
 */
export function sortPropertyListings<T extends SortableProperty>(
  listings: readonly T[],
  order: PropertySortOrder,
): T[] {
  if (order === 'default') return [...listings];

  return listings
    .map((listing, index) => ({ listing, index }))
    .sort((left, right) => {
      let comparison = 0;

      if (order === 'price-low-high' || order === 'price-high-low') {
        const leftPrice = comparablePrice(left.listing.askingPrice);
        const rightPrice = comparablePrice(right.listing.askingPrice);
        if (leftPrice === null && rightPrice !== null) comparison = 1;
        else if (leftPrice !== null && rightPrice === null) comparison = -1;
        else if (leftPrice !== null && rightPrice !== null) {
          comparison = order === 'price-low-high'
            ? leftPrice - rightPrice
            : rightPrice - leftPrice;
        }
      } else if (order === 'newest') {
        const leftDate = comparableDate(left.listing.createdAt);
        const rightDate = comparableDate(right.listing.createdAt);
        if (leftDate === null && rightDate !== null) comparison = 1;
        else if (leftDate !== null && rightDate === null) comparison = -1;
        else if (leftDate !== null && rightDate !== null) comparison = rightDate - leftDate;
      } else if (order === 'title-a-z') {
        comparison = left.listing.title.localeCompare(right.listing.title, 'en-IN', {
          sensitivity: 'base',
          numeric: true,
        });
      }

      return comparison || left.index - right.index;
    })
    .map(({ listing }) => listing);
}
