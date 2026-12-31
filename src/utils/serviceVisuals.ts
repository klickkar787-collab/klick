type ServiceVisualSource = {
  category: string;
  name?: string;
  imageUrl?: string;
};

// CMS-approved URLs always win. Free Unsplash photos are used for the
// service-specific defaults; photographer attribution is kept beside each URL.
const SERVICE_VISUALS: Array<{ match: RegExp; imageUrl: string }> = [
  {
    match: /\b(?:ac|air conditioner|air conditioning|split ac|window ac)\b/i,
    // Joel Muniz — technician servicing an outdoor air-conditioning unit.
    imageUrl: 'https://images.unsplash.com/photo-1792799881226-e841c0f9c125?auto=format&fit=crop&fm=jpg&q=80&w=1200',
  },
  {
    match: /\b(?:plumb|plumber|pipe repair|drainage|faucet)\b/i,
    // Timur Shakerzianov — plumbing pipe repair under a sink.
    imageUrl: 'https://images.unsplash.com/photo-1676210133055-eab6ef033ce3?auto=format&fit=crop&fm=jpg&q=80&w=1200',
  },
  {
    match: /\b(?:electric|electrical|wiring|light fitting)\b/i,
    // Rendy Novantino — electrician working on indoor wiring and lighting.
    imageUrl: 'https://images.unsplash.com/photo-1741388222137-c0d3007ec173?auto=format&fit=crop&fm=jpg&q=80&w=1200',
  },
  {
    match: /\b(?:sofa|upholstery|mattress|carpet|rug)\b/i,
    // Giorgio Trovato — professional-style upholstery vacuum cleaning.
    imageUrl: 'https://images.unsplash.com/photo-1686178827149-6d55c72d81df?auto=format&fit=crop&fm=jpg&q=80&w=1200',
  },
  {
    match: /\b(?:kitchen|bathroom|window|glass|floor|balcony|move.in|move.out|office deep|post.construction|cleaning|sanitization)\b/i,
    // everdrop GmbH — person cleaning a kitchen sink and counter.
    imageUrl: 'https://images.unsplash.com/photo-1642505172378-a6f5e5b15580?auto=format&fit=crop&fm=jpg&q=80&w=1200',
  },
  {
    match: /\b(?:carpenter|carpentry|woodwork|woodworking|furniture repair)\b/i,
    // Zoshua Colah — woodworking and board finishing in a Mumbai workshop.
    imageUrl: 'https://images.unsplash.com/photo-1769430838012-8e1270d41f46?auto=format&fit=crop&fm=jpg&q=80&w=1200',
  },
];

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

  const serviceName = service.name?.trim();
  if (serviceName) {
    const specificVisual = SERVICE_VISUALS.find(({ match }) => match.test(serviceName));
    if (specificVisual) return specificVisual.imageUrl;
  }

  return CATEGORY_VISUALS[service.category.trim().toLowerCase()];
}
