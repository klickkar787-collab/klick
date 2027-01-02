export function isCashOnSiteAvailable(allowCashOnSite: boolean | undefined, maxLimit: number | undefined): boolean {
  const effectiveLimit = maxLimit ?? 20000;
  return allowCashOnSite === true && Number.isFinite(effectiveLimit) && effectiveLimit > 0;
}
