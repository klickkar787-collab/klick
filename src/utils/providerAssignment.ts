export type ProviderCandidate = { id: string; name: string };
export type ProviderAccountCandidate = ProviderCandidate & { role: string };

/**
 * Resolve only configured providers or user accounts explicitly holding the provider role.
 * Admin and customer accounts must never be assignable as service providers.
 */
export function resolveAssignableProvider(
  providerId: string,
  providers: readonly ProviderCandidate[],
  users: readonly ProviderAccountCandidate[],
): ProviderCandidate | undefined {
  if (!providerId) return undefined;
  return providers.find((provider) => provider.id === providerId)
    || users.find((user) => user.id === providerId && user.role === 'provider');
}
