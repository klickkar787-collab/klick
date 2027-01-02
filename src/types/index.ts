export type UserRole = 'customer' | 'provider' | 'admin';

export type PartnerType = 'vendor' | 'technician' | 'field_sales';

export type BookingStatus =
  | 'Requested'
  | 'Under Review'
  | 'Quote Sent'
  | 'Accepted'
  | 'Scheduled'
  | 'In Progress'
  | 'Completed'
  | 'Cancelled'
  | 'Rejected'
  | 'Awaiting Information';

export type BookingType =
  | 'Service Booking'
  | 'Project Booking'
  | 'Product Booking'
  | 'Job Work Booking'
  | 'AMC / Maintenance Booking'
  | 'Site Visit / Inspection Booking';

export type PaymentMode =
  | 'Pay Now (Online)'
  | 'UPI'
  | 'NEFT'
  | 'RTGS'
  | 'IMPS'
  | 'Bank Transfer'
  | 'Demand Draft (DD)'
  | 'Cash on Site'
  | 'Bank Transfer (NEFT/RTGS)';

export type PaymentStatus =
  | 'Pending'
  | 'Paid'
  | 'Partially Paid'
  | 'Failed'
  | 'Refunded'
  | 'Unpaid'
  | 'Cancelled';

export type PaymentPlanType =
  | 'Advance Payment'
  | 'Part Payment'
  | 'Full Payment';

export interface PaymentRecord {
  id: string;
  receiptNumber: string; // e.g. "KK-REC-2026-001"
  idempotencyKey?: string;
  bookingId?: string;
  bookingNumber?: string;
  quotationId?: string;
  invoiceId?: string;
  invoiceNumber?: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  amount: number;
  paymentPlan: PaymentPlanType;
  paymentMode: PaymentMode;
  status: PaymentStatus;
  transactionRef?: string; // UTR or Txn ID or DD Number
  bankName?: string;
  date: string;
  notes?: string;
  recordedBy?: string; // e.g. "Admin Manual" or "Customer Online Gateway"
  totalBillAmount?: number;
  balanceRemaining?: number;
}

export interface PaymentTermsConfig {
  standardAdvancePercentage: number; // e.g. 40
  allowCashOnSite: boolean;
  cashOnSiteMaxLimit: number;
  termsClauses: string[];
  cancellationRefundPolicy: string;
}

export interface ServiceItem {
  id: string;
  name: string;
  category: string;
  hsnSac: string;
  description: string;
  basePrice: number;
  unit: string;
  imageUrl: string;
  features: string[];
  popular?: boolean;
  itemType?: 'service' | 'product' | 'jobwork';
  inStock?: boolean;
  priceOnRequest?: boolean;
  published?: boolean;
  estimatedDuration?: string;
  benefits?: string[];
  included?: string[];
  excluded?: string[];
  process?: string[];
  faqs?: string[];
  indicativePriceMin?: number;
  indicativePriceMax?: number;
  pricingNote?: string;
}

export interface QuotationItem {
  id: string;
  description: string;
  hsnSac: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  amount: number;
  type: 'material' | 'labour' | 'equipment';
}

export interface Quotation {
  id: string;
  bookingId: string;
  quotationNumber: string;
  date: string;
  validUntil: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  customerAddress: string;
  serviceCategory: string;
  placeOfSupply?: string;
  items: QuotationItem[];
  subtotal: number;
  discount: number;
  gstRate: number; // e.g. 18
  gstType: 'CGST_SGST' | 'IGST';
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  grandTotal: number;
  terms: string[];
  status: 'Draft' | 'Sent' | 'Approved' | 'Rejected' | 'Expired';
  providerNotes?: string;
}

export interface InvoiceItem {
  id: string;
  description: string;
  hsnSac: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  taxableValue: number;
  gstRate: number; // 18%
  cgstRate: number;
  cgstAmount: number;
  sgstRate: number;
  sgstAmount: number;
  igstRate: number;
  igstAmount: number;
  total: number;
}

export interface GSTInvoice {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string;
  bookingId?: string;
  quotationId?: string;
  placeOfSupply: string; // "09-Uttar Pradesh" or "07-Delhi"
  stateCode: string;
  reverseCharge: 'Yes' | 'No';
  // Customer details
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  customerAddress: string;
  customerGstin?: string;
  customerPan?: string;
  // Items & totals
  items: InvoiceItem[];
  taxableAmount: number;
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  grandTotal: number;
  amountInWords: string;
  paymentStatus: PaymentStatus;
  paymentMode?: PaymentMode;
  paymentDate?: string;
  notes?: string;
  paidAmount?: number;
}

export type SiteVisitProposalStatus = 'pending' | 'confirmed' | 'declined';

export interface BookingSiteVisitProposal {
  visitDate: string;
  timeSlot: string;
  notes: string;
  status: SiteVisitProposalStatus;
  requestedAt: string;
  requestedBy: string;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewNotes?: string;
}

export interface BookingSiteVisitPhoto {
  id: string;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  size: number;
  caption: string;
  uploadedAt: string;
  uploadedBy: string;
}

export interface Booking {
  id: string;
  bookingNumber: string;
  bookingType: BookingType;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  customerAddress: string;
  serviceId: string;
  serviceName: string;
  serviceCategory: string;
  serviceArea: string;
  preferredDate: string;
  preferredTimeSlot: string;
  description: string;
  budgetEstimate?: number;
  urgency: 'Standard' | 'Urgent (Within 24 Hrs)' | 'Emergency';
  status: BookingStatus;
  createdAt: string;
  assignedProviderId?: string;
  assignedProviderName?: string;
  quotationId?: string;
  invoiceId?: string;
  statusNotes?: string;
  progressPercentage?: number;
  images?: string[];
  siteVisitProposal?: BookingSiteVisitProposal;
  siteVisitPhotos?: BookingSiteVisitPhoto[];
  // Payment tracking & Terms
  paymentStatus: PaymentStatus;
  paidAmount: number;
  paymentMode?: PaymentMode;
  paymentPlan?: PaymentPlanType;
  termsAccepted: boolean;
}

export interface TelegramLead {
  id: string;
  source?: 'property_marketplace' | 'ai_chat' | 'contact_form' | 'telegram' | 'local_preview' | string;
  telegramChatId: string;
  username?: string;
  name: string;
  phone: string;
  serviceRequired: string;
  location: string;
  budget: string;
  status: 'New' | 'Contacted' | 'Qualified' | 'Converted' | 'Closed';
  assignedTo?: string;
  assignedToName?: string;
  createdAt: string;
  chatHistory: {
    sender: 'user' | 'bot' | 'admin';
    message: string;
    timestamp: string;
  }[];
  adminNotes?: string;
  linkedBookingId?: string;
}

export interface ServiceProvider {
  id: string;
  userId?: string;
  name: string;
  phone: string;
  email: string;
  specialization: string[];
  rating: number;
  completedJobs: number;
  activeJobs: number;
  experienceYears: number;
  status: 'Active' | 'Busy' | 'Offline';
  panNumber: string;
  partnerType?: PartnerType;
}

export interface AIChatMessage {
  role: 'user' | 'model';
  text: string;
  timestamp: string;
}

export interface AIChatSession {
  id: string;
  startTime: string;
  messages: AIChatMessage[];
  leadCaptured?: {
    name?: string;
    phone?: string;
    serviceRequired?: string;
    location?: string;
    budget?: string;
  };
  status: 'Active' | 'Lead Captured' | 'Escalated to Human' | 'Closed';
}

export interface AppSettings {
  companyName: string;
  legalEntity: string;
  gstin: string;
  cin: string;
  pan: string;
  tan: string;
  msme: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  shopCode: string;
  googleProfileUrl: string;
  bankAccount: {
    accountHolder: string;
    bankName: string;
    accountNumber: string;
    ifsc: string;
    branch: string;
  };
  whatsapp: {
    enabled: boolean;
    phoneNumber: string;
    defaultMessage: string;
  };
  telegram: {
    enabled: boolean;
    botToken: string;
    botUsername: string;
    autoReply: boolean;
  };
  aiChatbot: {
    enabled: boolean;
    welcomeMessage: string;
    botName: string;
  };
  paymentTerms: PaymentTermsConfig;
}

export type ProfileAvatarPreset = 'male' | 'female' | 'neutral';

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  password: string;
  role: UserRole;
  phone: string;
  companyName?: string;
  avatarPreset?: ProfileAvatarPreset;
  avatarUrl?: string;
  gstin?: string;
  address?: string;
  status: 'Active' | 'Suspended' | 'Pending' | 'Disabled';
  createdAt: string;
  lastLogin?: string;
  providerSpecialization?: string[];
  partnerType?: PartnerType;
}

export interface OfferItem {
  id: string;
  code: string;
  title: string;
  discountPercentage: number;
  maxDiscount?: number;
  description: string;
  validUntil: string;
  active: boolean;
  serviceCategory?: string;
}

export interface SiteTestimonial {
  id: string;
  quote: string;
  author: string;
  role?: string;
  company?: string;
  rating?: number;
  active?: boolean;
}

export interface SiteClient {
  id: string;
  name: string;
  logoUrl?: string;
  websiteUrl?: string;
  active?: boolean;
}

export type SiteGalleryCategory = 'Prefabrication' | 'Fabrication' | 'Automation' | 'Security' | 'Services';

export interface SiteGalleryItem {
  id: string;
  title: string;
  category: SiteGalleryCategory;
  imageUrl: string;
  imageAlt?: string;
  description?: string;
  active?: boolean;
}

export interface SitePropertyCategoryContent {
  value: PropertyCategory;
  title: string;
  description: string;
  imageUrl: string;
  imageAlt: string;
}

export type InfoPageKey = 'faq' | 'blog' | 'terms' | 'privacy' | 'partner-agreement' | 'disclaimers' | 'subscription-plans';

export interface InfoPageFaqItem {
  question: string;
  answer: string;
}

export interface InfoPageBlogPost {
  category: string;
  readTime: string;
  title: string;
  summary: string;
  imageUrl: string;
  content: string;
}

export interface InfoPageSubscriptionPlan {
  id: string;
  name: string;
  audience: string;
  description: string;
  examples: string[];
  active?: boolean;
}

export interface InfoPageEditorContent {
  eyebrow: string;
  title: string;
  introduction: string;
  heroImageUrl: string;
  contentText: string;
  faqItems?: InfoPageFaqItem[];
  blogPosts?: InfoPageBlogPost[];
  subscriptionPlans?: InfoPageSubscriptionPlan[];
}

export type ManagedSitePageKey =
  | 'home' | 'about' | 'services' | 'how-it-works' | 'why-choose-us' | 'trust' | 'contact'
  | 'prefabrication' | 'fabrication' | 'automation' | 'security' | 'maintenance' | 'renovation' | 'construction' | 'property';

export interface ManagedSitePageBlock {
  id: string;
  title: string;
  body: string;
  imageUrl: string;
  imageAlt: string;
  active?: boolean;
}

export interface ManagedSitePageContent {
  eyebrow: string;
  title: string;
  introduction: string;
  heroImageUrl: string;
  contentText: string;
  blocks: ManagedSitePageBlock[];
}

export interface SiteContent {
  heroTagline: string;
  heroHeadline: string;
  heroSubheadline: string;
  announcementBar: string;
  aboutHeadline: string;
  aboutDescription: string;
  footerNotice: string;
  testimonials?: SiteTestimonial[];
  clients?: SiteClient[];
  galleryItems?: SiteGalleryItem[];
  propertyPageHeadline?: string;
  propertyPageIntroduction?: string;
  propertyCategories?: SitePropertyCategoryContent[];
  infoPages?: Partial<Record<InfoPageKey, InfoPageEditorContent>>;
  managedPages?: Partial<Record<ManagedSitePageKey, ManagedSitePageContent>>;
}


export type PropertyCategory =
  | 'Residential Property'
  | 'Commercial Property'
  | 'Industrial Property'
  | 'Farm House'
  | 'Agricultural Property';

export interface PropertyListing {
  id: string;
  title: string;
  category: PropertyCategory;
  location: string;
  plotArea: string;
  builtUpArea: string;
  askingPrice: number | null;
  availability: 'Available for Sale';
  imageUrl: string;
  additionalImages: string[];
  description: string;
  features: string[];
  isSample: boolean;
  isPublished: boolean;
  createdAt?: string;
  updatedAt?: string;
}
