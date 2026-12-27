export type ProviderCandidate = { id: string; name: string; status?: string };
export type ProviderAccountCandidate = ProviderCandidate & { role: string; status?: string };

/**
 * Resolve only available configured providers or active user accounts explicitly
 * holding the provider role. A known inactive account always overrides a stale
 * provider-profile snapshot so disabled accounts cannot be assigned.
 */
export function resolveAssignableProvider(
  providerId: string,
  providers: readonly ProviderCandidate[],
  users: readonly ProviderAccountCandidate[],
): ProviderCandidate | undefined {
  if (!providerId) return undefined;

  const account = users.find((user) => user.id === providerId);
  if (account) {
    return account.role === 'provider' && account.status === 'Active' ? account : undefined;
  }

  const provider = providers.find((candidate) => candidate.id === providerId);
  return provider && provider.status !== 'Offline' ? provider : undefined;
}
