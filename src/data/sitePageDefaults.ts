import type { ManagedSitePageContent, ManagedSitePageKey } from '../types';

export const SITE_PAGE_EDITOR_OPTIONS: Array<{ value: ManagedSitePageKey; label: string; group: string }> = [
  { value: 'home', label: 'Home Page / Hero', group: 'Main pages' },
  { value: 'about', label: 'About Us', group: 'Main pages' },
  { value: 'services', label: 'Our Services', group: 'Main pages' },
  { value: 'prefabrication', label: 'Prefabrication', group: 'Service categories' },
  { value: 'fabrication', label: 'Fabrication', group: 'Service categories' },
  { value: 'automation', label: 'Automation', group: 'Service categories' },
  { value: 'security', label: 'Security', group: 'Service categories' },
  { value: 'maintenance', label: 'Maintenance', group: 'Service categories' },
  { value: 'renovation', label: 'Renovation', group: 'Service categories' },
  { value: 'construction', label: 'Construction', group: 'Service categories' },
  { value: 'property', label: 'KlickKar Property', group: 'Other sections' },
  { value: 'how-it-works', label: 'How It Works', group: 'Other sections' },
  { value: 'why-choose-us', label: 'Why Choose KlickKar', group: 'Other sections' },
  { value: 'trust', label: 'Clients & Testimonials', group: 'Other sections' },
  { value: 'contact', label: 'Contact Us', group: 'Other sections' },
];

const page = (eyebrow: string, title: string, introduction: string): ManagedSitePageContent => ({
  eyebrow, title, introduction, heroImageUrl: '', contentText: '', blocks: [],
});

export const SITE_PAGE_EDITOR_DEFAULTS: Record<ManagedSitePageKey, ManagedSitePageContent> = {
  home: page('NO FIKAR • JUST CLICK KAR', 'Engineering Services & Property Enquiries', 'Explore currently published services and property listings. Share your requirements for review and receive a quotation based on the confirmed scope.'),
  about: page('About KlickKar.com', 'About KlickKar', 'KlickKar brings service enquiries and property listings together in one place. Explore the relevant category and share your requirements for review.'),
  services: page('Explore KlickKar Services', 'Services for Projects, Homes & Businesses', 'Browse the currently published service categories. Share your requirements to receive details and a quotation based on the confirmed scope.'),
  prefabrication: page('KlickKar Services', 'Prefabrication', 'Explore published prefabrication services. Compare the available scope and share your requirements for a quotation based on the confirmed project details.'),
  fabrication: page('KlickKar Services', 'Fabrication', 'Explore published fabrication services. Compare the available scope and share your requirements for a quotation based on the confirmed project details.'),
  automation: page('KlickKar Services', 'Automation', 'Explore published automation services. Compare the available scope and share your requirements for a quotation based on the confirmed project details.'),
  security: page('KlickKar Services', 'Security', 'Explore published security services. Compare the available scope and share your requirements for a quotation based on the confirmed project details.'),
  maintenance: page('KlickKar Services', 'Maintenance', 'Explore published maintenance services. Compare the available scope and share your requirements for a quotation based on the confirmed project details.'),
  renovation: page('KlickKar Services', 'Renovation', 'Explore published renovation services. Compare the available scope and share your requirements for a quotation based on the confirmed project details.'),
  construction: page('KlickKar Services', 'Construction', 'Explore published construction services. Compare the available scope and share your requirements for a quotation based on the confirmed project details.'),
  property: page('KlickKar Real Estate', 'Properties for Sale', 'Residential, commercial, industrial, farmhouse aur agricultural property listings. Site inspection aur details ke liye enquiry bhejein.'),
  'how-it-works': page('A clear enquiry process', 'How KlickKar Works', 'From the first enquiry to the agreed next steps, the process is based on clear requirements and written confirmation.'),
  'why-choose-us': page('KlickKar', 'A clearer way to start your enquiry', 'Review the relevant category, share your requirements and confirm the agreed scope in writing before proceeding.'),
  trust: page('Our Network', 'Clients & Partners', 'View the client and partner information shared by KlickKar. Customer feedback is shown as provided and approved for publication.'),
  contact: page('Connect With KlickKar', 'Contact KlickKar.com', "KlickKar's registered office is in Noida. Service availability is reviewed against the project location and confirmed scope."),
};
