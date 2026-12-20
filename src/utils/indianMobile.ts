export function normalizeIndianMobile(value: string): string | null {
  const compact = value.trim().replace(/[\\s()-]/g, '');
  const nationalNumber = compact.replace(/^\\+91/, '');
  return /^[6-9]\\d{9}$/.test(nationalNumber) ? nationalNumber : null;
}
