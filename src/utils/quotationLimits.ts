export const MAX_PROVIDER_QUOTATION_AMOUNT = 100_000_000;

export function isValidProviderQuotationAmount(value: unknown): boolean {
  return typeof value === 'number'
    && Number.isFinite(value)
    && value > 0
    && value <= MAX_PROVIDER_QUOTATION_AMOUNT;
}
