export interface CmsBundleSnapshot {
  services: unknown[];
  offers: unknown[];
  siteContent: Record<string, unknown>;
}

export const serializeCmsBundle = (snapshot: CmsBundleSnapshot): string =>
  JSON.stringify({ bundle: snapshot });

export const hasCmsBundleChanged = (nextPayload: string, lastPersistedPayload: string | null): boolean =>
  nextPayload !== lastPersistedPayload;
