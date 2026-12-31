type ServiceVisualSource = {
  category: string;
  imageUrl?: string;
};

// Reuse the approved image set already present in the public service catalogue.
// Explicit CMS image URLs always take priority over these category-level defaults.
const CATEGORY_VISUALS: Record<string, string> = {
  prefabrication: 'https://images.unsplash.com/photo-1587293852726-70cdb56c2866?q=80&w=1200&auto=format&fit=crop',
  fabrication: 'https://images.unsplash.com/photo-1504917599217-d4dc5ebe6122?q=80&w=1200&auto=format&fit=crop',
  automation: 'https://images.unsplash.com/photo-1558002038-1055907df827?q=80&w=1200&auto=format&fit=crop',
  security: 'https://images.unsplash.com/photo-1557597774-9d273605dfa9?q=80&w=1200&auto=format&fit=crop',
  'ac services': 'https://images.unsplash.com/photo-1581578731548-c64695cc6952?q=80&w=1200&auto=format&fit=crop',
  maintenance: 'https://images.unsplash.com/photo-1581578731548-c64695cc6952?q=80&w=1200&auto=format&fit=crop',
  renovation: 'https://images.unsplash.com/photo-1503387762-592deb58ef4e?q=80&w=1200&auto=format&fit=crop',
  construction: 'https://images.unsplash.com/photo-1503387762-592deb58ef4e?q=80&w=1200&auto=format&fit=crop',
  'klickkar property': 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?q=80&w=1200&auto=format&fit=crop',
  services: 'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?q=80&w=1200&auto=format&fit=crop',
};

export function getServiceVisualUrl(service: ServiceVisualSource): string | undefined {
  const suppliedImage = service.imageUrl?.trim();
  if (suppliedImage) return suppliedImage;
  return CATEGORY_VISUALS[service.category.trim().toLowerCase()];
}
