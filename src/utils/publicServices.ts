type PublicServiceCandidate = {
  id: string;
  published?: boolean;
};

export function getPublicBookableServices<T extends PublicServiceCandidate>(
  services: readonly T[],
): T[] {
  return services.filter((service) => service.published !== false);
}

export function findLeadConversionService<T extends PublicServiceCandidate & { name: string; category: string }>(
  services: readonly T[],
  requirement: string,
): T | undefined {
  const normalizedRequirement = requirement.trim().toLowerCase();
  if (!normalizedRequirement) return undefined;
  const publicServices = getPublicBookableServices(services);
  return publicServices.find((service) => service.name.trim().toLowerCase() === normalizedRequirement)
    ?? publicServices.find((service) =>
      service.name.toLowerCase().includes(normalizedRequirement)
      || service.category.toLowerCase().includes(normalizedRequirement)
    );
}

export function resolveBookableServiceId<T extends PublicServiceCandidate>(
  services: readonly T[],
  preselectedServiceId: string | null | undefined,
  currentServiceId: string,
): string {
  const publicServices = getPublicBookableServices(services);
  if (preselectedServiceId && publicServices.some((service) => service.id === preselectedServiceId)) {
    return preselectedServiceId;
  }
  if (publicServices.some((service) => service.id === currentServiceId)) {
    return currentServiceId;
  }
  return publicServices[0]?.id ?? 'general';
}
