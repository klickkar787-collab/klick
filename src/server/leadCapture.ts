export type CapturedLead = {
  name: string;
  phone: string;
  serviceRequired: string;
  location: string;
  budget: string;
};

export function normalizeCapturedLead(value: unknown): CapturedLead | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  const name = typeof candidate.name === 'string' ? candidate.name.trim().slice(0, 120) : '';
  const phone = typeof candidate.phone === 'string' ? candidate.phone.trim().replace(/[\s()-]/g, '').slice(0, 16) : '';
  const serviceRequired = typeof candidate.serviceRequired === 'string' ? candidate.serviceRequired.trim().slice(0, 220) : '';
  const location = typeof candidate.location === 'string' ? candidate.location.trim().slice(0, 240) : '';
  const budget = typeof candidate.budget === 'string' ? candidate.budget.trim().slice(0, 80) : '';
  if (!name || !/^(?:\+91)?[6-9]\d{9}$/.test(phone) || !serviceRequired || !location) return null;
  return { name, phone, serviceRequired, location, budget };
}
