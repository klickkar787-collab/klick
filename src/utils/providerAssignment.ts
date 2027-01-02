export type ProviderCandidate = { id: string; userId?: string; name: string; status?: string };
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

  const provider = providers.find((candidate) => candidate.id === providerId);
  if (!provider) {
    // Local preview accounts can be assigned without a persisted provider profile.
    const accountOnly = users.find((user) => user.id === providerId);
    return accountOnly?.role === 'provider' && accountOnly.status === 'Active' ? accountOnly : undefined;
  }
  if (provider.status === 'Offline') return undefined;

  // Provider profile IDs and login-account IDs are distinct database identifiers.
  // If a profile is linked, its account must still be an active provider account.
  if (provider.userId) {
    const account = users.find((user) => user.id === provider.userId);
    return account?.role === 'provider' && account.status === 'Active' ? provider : undefined;
  }

  // Backward compatibility for local preview fixtures whose IDs are shared.
  const account = users.find((user) => user.id === providerId);
  if (account) return account.role === 'provider' && account.status === 'Active' ? account : undefined;
  return provider;
}
