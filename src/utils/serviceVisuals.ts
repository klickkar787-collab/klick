type ServiceVisualSource = {
  category: string;
  name?: string;
  imageUrl?: string;
};

const SERVICE_VISUALS: Array<{ match: RegExp; imageUrl: string }> = [
  { match: /\b(?:portable toilet|mobile toilet|toilet cabin)\b/i, imageUrl: '/assets/services/portable-toilet.svg' },
  { match: /\b(?:porta cabin|portable cabin|guard cabin|portable office|prefabricated|prefab cabin|modular cabin)\b/i, imageUrl: '/assets/services/prefabricated-cabin.svg' },
  { match: /\b(?:sliding gate motor|swing gate motor|shutter motor|boom barrier|gate automation|automatic gate)\b/i, imageUrl: '/assets/services/gate-automation.svg' },
  { match: /\b(?:smart home|home automation|smart automation|automated lighting|smart switch)\b/i, imageUrl: '/assets/services/smart-home-automation.svg' },
  { match: /\b(?:video door phone|biometric|rfid|door sensor|motion detector|smoke alarm|fire alarm|alarm monitoring|access control|security access)\b/i, imageUrl: '/assets/services/access-control-security.svg' },
  { match: /\b(?:cctv|security camera|surveillance camera)\b/i, imageUrl: '/assets/services/cctv-security.svg' },
  { match: /\b(?:metal structure|metal shed|metal fabrication|front elevation|balcony grills?|grills?|railings?|stairs?|welding|fabrication shed|main gate|sliding gates?|swing gates?|steel gates?)\b/i, imageUrl: '/assets/services/metal-fabrication.svg' },
  { match: /\b(?:water tank|tank cleaning|rooftop tank|underground tank)\b/i, imageUrl: '/assets/services/water-tank-cleaning.svg' },
  { match: /\b(?:geyser|inverter|microwave|refrigerator|washing machine|water purifier|ro|appliance repair)\b/i, imageUrl: '/assets/services/home-appliance-repair.svg' },
  { match: /\b(?:pest control|pest inspection|termite treatment)\b/i, imageUrl: '/assets/services/pest-control.svg' },
  { match: /\b(?:paint|painting|false ceiling|pop work|remodel|renovation|waterproofing|seepage)\b/i, imageUrl: '/assets/services/renovation-painting.svg' },
  { match: /\b(?:civil work|masonry|brickwork|plastering|foundation|boundary wall|flooring|turnkey|rcc|construction)\b/i, imageUrl: '/assets/services/civil-construction.svg' },
  {
    match: /\b(?:ac|air conditioner|air conditioning|split ac|window ac)\b/i,
    // Joel Muniz — AC technician servicing an outdoor unit.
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
    // Giorgio Trovato — upholstery and textile cleaning.
    imageUrl: 'https://images.unsplash.com/photo-1686178827149-6d55c72d81df?auto=format&fit=crop&fm=jpg&q=80&w=1200',
  },
  {
    match: /\b(?:kitchen|bathroom|window|glass|floor|balcony|move.in|move.out|office deep|post.construction|cleaning|sanitization)\b/i,
    // everdrop GmbH — kitchen and surface cleaning.
    imageUrl: 'https://images.unsplash.com/photo-1642505172378-a6f5e5b15580?auto=format&fit=crop&fm=jpg&q=80&w=1200',
  },
  {
    match: /\b(?:carpenter|carpentry|woodwork|woodworking|furniture repair)\b/i,
    // Zoshua Colah — woodworking in a Mumbai workshop.
    imageUrl: 'https://images.unsplash.com/photo-1769430838012-8e1270d41f46?auto=format&fit=crop&fm=jpg&q=80&w=1200',
  },
];

const CATEGORY_VISUALS: Record<string, string> = {
  prefabrication: '/assets/services/prefabricated-cabin.svg',
  fabrication: '/assets/services/metal-fabrication.svg',
  automation: '/assets/services/gate-automation.svg',
  security: '/assets/services/cctv-security.svg',
  'ac services': 'https://images.unsplash.com/photo-1581578731548-c64695cc6952?q=80&w=1200&auto=format&fit=crop',
  maintenance: 'https://images.unsplash.com/photo-1581578731548-c64695cc6952?q=80&w=1200&auto=format&fit=crop',
  renovation: '/assets/services/renovation-painting.svg',
  construction: '/assets/services/civil-construction.svg',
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
