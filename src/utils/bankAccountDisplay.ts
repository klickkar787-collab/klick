/**
 * Mask a bank account number for routine UI display.
 * Always hides at least six characters and exposes only the final four digits.
 */
export function maskBankAccountNumber(value: string | null | undefined): string {
  const normalized = typeof value === 'string' ? value.replace(/\s+/g, '') : '';
  if (!normalized) return '';
  const hiddenLength = Math.max(6, normalized.length - 4);
  return `${'•'.repeat(hiddenLength)}${normalized.slice(-4)}`;
}
