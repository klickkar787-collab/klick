type PublicServiceCandidate = {
  id: string;
  published?: boolean;
};

export function getPublicBookableServices<T extends PublicServiceCandidate>(
  services: readonly T[],
): T[] {
  return services.filter((service) => service.published !== false);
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
