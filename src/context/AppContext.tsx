import { normalizeCapturedLead } from '../server/leadCapture';
import { hasCmsBundleChanged, serializeCmsBundle } from '../utils/cmsPersistence';
import { persistJsonToBrowserStorage, persistSettingsToBrowserStorage, removeBrowserStorageItems, sanitizeSettingsForBrowserStorage } from '../utils/settingsStorage';
import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import {
  UserRole,
  Booking,
  BookingStatus,
  BookingSiteVisitProposal,
  BookingSiteVisitPhoto,
  BookingType,
  Quotation,
  GSTInvoice,
  TelegramLead,
  ServiceItem,
  ServiceProvider,
  AppSettings,
  AIChatSession,
  UserAccount,
  ProfileAvatarPreset,
  OfferItem,
  SiteContent,
  PaymentRecord,
  PaymentMode,
  PaymentStatus,
  PaymentPlanType,
  PaymentTermsConfig,
  PropertyListing,
} from '../types';
import {
  INITIAL_SERVICES,
  INITIAL_PROVIDERS,
  INITIAL_BOOKINGS,
  INITIAL_QUOTATIONS,
  INITIAL_INVOICES,
  INITIAL_TELEGRAM_LEADS,
  INITIAL_OFFERS,
  INITIAL_SITE_CONTENT,
  INITIAL_PAYMENTS,
} from '../data/initialData';
import { OFFICIAL_COMPANY_DETAILS } from '../data/companyDetails';
import { calculateGSTBreakdown, numberToIndianWords } from '../utils/gstHelper';
import { sanitizeLocalPreviewLeads } from '../utils/leadPreview';
import { resolveAssignableProvider } from '../utils/providerAssignment';
import { acquireLeadConversionLock, assertLeadCanConvert, parseLeadBudgetAmount } from '../utils/leadConversion';
import { addServiceWithinLimit, createUniqueServiceId, importServiceDraftsWithinLimit } from '../utils/serviceCatalogLimit';
import { findLeadConversionService } from '../utils/publicServices.ts';
import { addOfferWithinLimit } from '../utils/offerCatalogLimit.ts';
import { canManuallySetInvoiceStatus } from '../utils/invoicePaymentStatus.ts';
import { exceedsOutstandingBalance } from '../utils/money.ts';
import { CASHFREE_RETURN_MAX_ATTEMPTS, CASHFREE_RETURN_RETRY_DELAY_MS, getCashfreeReturnAction } from '../utils/cashfreeReturn.ts';

const INITIAL_AI_SESSIONS: AIChatSession[] = [
  {
    id: 'ai-sess-01',
    startTime: '2026-10-23T10:14:00Z',
    status: 'Lead Captured',
    messages: [
      {
        role: 'model',
        text: 'Namaste! I am KlickKar AI Assistant. How can our engineering & fabrication team assist your project today?',
        timestamp: '10:14 AM',
      },
      {
        role: 'user',
        text: 'Hello, I would like to enquire about an automatic sliding gate motor for a project in Noida. Please let me know what details are needed for a quotation.',
        timestamp: '10:15 AM',
      },
      {
        role: 'model',
        text: 'Namaste! We can review your gate automation enquiry. Please share the gate type, approximate dimensions if known, and project location. Specifications, compatibility, pricing, warranty and availability will be confirmed after review in a written quotation. A site visit may be coordinated if needed and subject to availability. May I know your preferred contact details?',
        timestamp: '10:15 AM',
      },
      {
        role: 'user',
        text: 'Please contact me to discuss the project requirements.',
        timestamp: '10:16 AM',
      },
      {
        role: 'model',
        text: 'Thank you. Your sample enquiry details have been captured for demonstration. The team would need to review the requirements and confirm the next steps.',
        timestamp: '10:16 AM',
      },
    ],
    leadCaptured: {
      name: 'Demo Customer',
      phone: '',
      serviceRequired: 'Smart Gate Automation',
      location: 'Sector 76, Noida',
      budget: '',
    },
  },
];

interface AppContextType {
  role: UserRole;
  setRole: (role: UserRole) => void;
  activeNav: string;
  setActiveNav: (nav: string) => void;

  // Authentication & RBAC
  currentUser: UserAccount | null;
  users: UserAccount[];
  login: (email: string, password: string, requiredRole?: UserRole) => Promise<{ success: boolean; message?: string; user?: UserAccount }>;
  logout: () => Promise<void>;
  updateOwnProfile: (profile: { name: string; phone: string; companyName?: string; avatarPreset?: ProfileAvatarPreset }) => Promise<UserAccount>;
  registerCustomer: (data: {
    name: string;
    email: string;
    password: string;
    phone: string;
    address?: string;
    companyName?: string;
    gstin?: string;
  }) => Promise<{ success: boolean; message?: string; user?: UserAccount }>;
  addUser: (user: Omit<UserAccount, 'id' | 'createdAt'>) => Promise<UserAccount>;
  updateUserStatus: (id: string, status: UserAccount['status']) => Promise<void>;
  updateUserPartnerType: (id: string, partnerType: NonNullable<UserAccount['partnerType']>) => Promise<void>;
  resetUserPassword: (id: string, newPassword: string) => Promise<void>;
  deleteUser: (id: string) => Promise<void>;
  isAuthModalOpen: boolean;
  setIsAuthModalOpen: (open: boolean) => void;
  authModalTargetRole: UserRole | null;
  openAuthModal: (targetRole?: UserRole) => void;

  // Property inventory
  properties: PropertyListing[];
  propertyLoadStatus: 'loading' | 'loaded' | 'error';
  retryPropertyLoad: () => void;
  addProperty: (property: Omit<PropertyListing, 'id' | 'createdAt' | 'updatedAt'>) => Promise<PropertyListing>;
  updateProperty: (property: PropertyListing) => Promise<PropertyListing>;
  deleteProperty: (id: string) => Promise<void>;

  // Data & Dynamic CMS
  cmsLoaded: boolean;
  cmsSaveStatus: 'idle' | 'saving' | 'saved' | 'error';
  cmsSaveError: string;
  retryCmsSave: () => void;
  services: ServiceItem[];
  addService: (service: Omit<ServiceItem, 'id'>) => ServiceItem;
  importServiceDrafts: (services: ServiceItem[]) => number;
  updateService: (service: ServiceItem) => void;
  deleteService: (id: string) => void;

  siteContent: SiteContent;
  updateSiteContent: (content: Partial<SiteContent>) => void;

  offers: OfferItem[];
  addOffer: (offer: Omit<OfferItem, 'id'>) => OfferItem;
  updateOffer: (offer: OfferItem) => void;
  deleteOffer: (id: string) => void;
  toggleOffer: (id: string) => void;

  providers: ServiceProvider[];
  bookings: Booking[];
  quotations: Quotation[];
  invoices: GSTInvoice[];
  leads: TelegramLead[];
  payments: PaymentRecord[];
  settings: AppSettings;
  settingsPersistenceStatus: 'idle' | 'loading' | 'ready' | 'saving' | 'saved' | 'error';

  // Modals & Active Items
  selectedInvoice: GSTInvoice | null;
  setSelectedInvoice: (invoice: GSTInvoice | null) => void;
  selectedQuotation: Quotation | null;
  setSelectedQuotation: (quote: Quotation | null) => void;
  isBookingModalOpen: boolean;
  setIsBookingModalOpen: (open: boolean) => void;
  closeBookingModal: () => void;
  preselectedServiceId: string | null;
  openBookingForService: (serviceId: string) => void;
  isTelegramModalOpen: boolean;
  setIsTelegramModalOpen: (open: boolean) => void;

  // Payment & Receipts
  activePaymentModal: {
    isOpen: boolean;
    idempotencyKey: string;
    booking?: Booking;
    invoice?: GSTInvoice;
    quotation?: Quotation;
  } | null;
  openPaymentModal: (opts: { booking?: Booking; invoice?: GSTInvoice; quotation?: Quotation }) => void;
  closePaymentModal: () => void;
  activeReceipt: PaymentRecord | null;
  setActiveReceipt: (receipt: PaymentRecord | null) => void;
  recordPayment: (payment: Omit<PaymentRecord, 'id' | 'receiptNumber'>) => Promise<PaymentRecord>;
  updatePaymentStatus: (id: string, status: PaymentStatus, transactionRef?: string) => void;
  updatePaymentTerms: (terms: Partial<PaymentTermsConfig>) => void;

  // Legal Modal
  isLegalModalOpen: boolean;
  setIsLegalModalOpen: (open: boolean) => void;
  legalModalTab: 'privacy' | 'terms' | 'payment';
  setLegalModalTab: (tab: 'privacy' | 'terms' | 'payment') => void;
  openLegalModal: (tab?: 'privacy' | 'terms' | 'payment') => void;

  // Operations
  addBooking: (
    booking: Omit<Booking, 'id' | 'bookingNumber' | 'createdAt' | 'status' | 'paymentStatus' | 'paidAmount' | 'termsAccepted' | 'bookingType'> & {
      bookingType?: BookingType;
      paymentStatus?: PaymentStatus;
      paidAmount?: number;
      paymentMode?: PaymentMode;
      paymentPlan?: PaymentPlanType;
      termsAccepted?: boolean;
    }
  ) => Booking;
  updateBookingStatus: (id: string, status: BookingStatus, notes?: string, progress?: number) => Promise<void>;
  proposeBookingSiteVisit: (bookingId: string, proposal: { visitDate: string; timeSlot: string; notes?: string }) => Promise<void>;
  uploadBookingSiteVisitPhoto: (bookingId: string, file: File, caption?: string) => Promise<void>;
  reviewBookingSiteVisitProposal: (bookingId: string, decision: 'confirmed' | 'declined', notes?: string) => Promise<void>;
  assignProviderToBooking: (bookingId: string, providerId: string) => Promise<void>;

  addQuotation: (quotation: Omit<Quotation, 'id' | 'quotationNumber' | 'date'>) => Promise<Quotation>;
  approveQuotation: (id: string) => Promise<void>;
  rejectQuotation: (id: string) => Promise<void>;

  createInvoiceFromBookingOrQuote: (
    bookingId?: string,
    quotationId?: string,
    customData?: Partial<GSTInvoice>
  ) => Promise<GSTInvoice>;
  updateInvoicePayment: (
    invoiceId: string,
    status: GSTInvoice['paymentStatus'],
    mode?: GSTInvoice['paymentMode'],
    notes?: string
  ) => Promise<void>;

  addTelegramLead: (data: { name: string; phone: string; serviceRequired: string; location: string; budget: string; initialMessage?: string }) => Promise<TelegramLead>;
  replyToTelegramLead: (leadId: string, message: string, sender?: 'admin' | 'bot') => void;
  propertyLeadsHasMore: boolean;
  propertyLeadsLoading: boolean;
  loadMorePropertyLeads: () => Promise<void>;
  addPropertyLeadNote: (leadId: string, message: string) => Promise<{ timestamp: string; status: TelegramLead['status'] }>;
  updateLeadStatus: (leadId: string, status: TelegramLead['status']) => Promise<void>;
  assignLeadToProvider: (leadId: string, providerId: string | null) => Promise<void>;
  convertLeadToBooking: (leadId: string) => Promise<Booking>;

  aiSessions: AIChatSession[];
  saveAiChatSession: (session: AIChatSession) => void;
  updateAiSessionStatus: (id: string, status: AIChatSession['status']) => void;

  updateSettings: (newSettings: Partial<AppSettings>) => void;
  resetAllData: () => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const STORAGE_KEYS = {
  BOOKINGS: 'klickkar_bookings_v2',
  QUOTATIONS: 'klickkar_quotations_v2',
  INVOICES: 'klickkar_invoices_v2',
  LEADS: 'klickkar_leads_v2',
  PAYMENTS: 'klickkar_payments_v2',
  SETTINGS: 'klickkar_settings_v2',
  ROLE: 'klickkar_user_role_v2',
  AI_SESSIONS: 'klickkar_ai_sessions_v2',
  AUTH_USER: 'klickkar_auth_user_v2',
  USERS: 'klickkar_users_v2',
  SERVICES: 'klickkar_services_v2',
  OFFERS: 'klickkar_offers_v2',
  SITE_CONTENT: 'klickkar_site_content_v2',
};

  const resolveNavFromHash = (hash: string): string | null => {
    if (hash.startsWith('#service/')) {
      try {
        return `service:${decodeURIComponent(hash.slice('#service/'.length))}`;
      } catch {
        return 'services';
      }
    }
    if (hash.startsWith('#services-category/')) {
      try {
        return `services-category:${decodeURIComponent(hash.slice('#services-category/'.length))}`;
      } catch {
        return 'services';
      }
    }
    if (hash.startsWith('#property-category/')) return 'klickkar-property';
    return null;
  };

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Authentication & Users
  // Authentication state is hydrated only from the server session; never trust localStorage for identity.
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const activeAdminUserIdRef = useRef<string | null>(null);
  // Prevent a delayed session-hydration or account-list response from restoring stale auth state.
  const authStateVersionRef = useRef(0);
  activeAdminUserIdRef.current = currentUser?.role === 'admin' ? currentUser.id : null;
  const [role, setRoleState] = useState<UserRole>('customer');

  const setRole = (newRole: UserRole) => {
    setRoleState(newRole);
    // UI role is a display state only; authorization is enforced by server sessions.
  };

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalTargetRole, setAuthModalTargetRole] = useState<UserRole | null>(null);

  const openAuthModal = (targetRole?: UserRole) => {
    setAuthModalTargetRole(targetRole || null);
    setIsAuthModalOpen(true);
  };

  const [activeNav, setActiveNav] = useState<string>(() => {
    if (typeof window === 'undefined') return 'home';
    return resolveNavFromHash(window.location.hash) || 'home';
  });

  useEffect(() => {
    const syncHashRoute = () => {
      const hashRoute = resolveNavFromHash(window.location.hash);
      if (hashRoute) {
        setActiveNav(hashRoute);
      } else if (activeNav.startsWith('service:') || activeNav.startsWith('services-category:')) {
        setActiveNav('services');
      }
    };
    window.addEventListener('hashchange', syncHashRoute);
    window.addEventListener('popstate', syncHashRoute);
    return () => {
      window.removeEventListener('hashchange', syncHashRoute);
      window.removeEventListener('popstate', syncHashRoute);
    };
  }, [activeNav]);
  const [cmsLoaded, setCmsLoaded] = useState(false);
  const [cmsSaveStatus, setCmsSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [cmsSaveError, setCmsSaveError] = useState('');
  const [cmsSaveRetry, setCmsSaveRetry] = useState(0);
  const [cmsLoadAttempt, setCmsLoadAttempt] = useState(0);
  const retryCmsSave = () => {
    if (!cmsLoaded) setCmsLoadAttempt((attempt) => attempt + 1);
    else setCmsSaveRetry((attempt) => attempt + 1);
  };
  const cmsSaveQueue = useRef<Promise<void>>(Promise.resolve());
  const cmsSaveVersion = useRef(0);
  const lastPersistedCmsPayloadRef = useRef<string | null>(null);
  const aiLeadSubmissionRef = useRef<Set<string>>(new Set());
  // Synchronous guard closes the gap before React state reflects a conversion.
  const convertedLeadIdsRef = useRef<Set<string>>(new Set());

  // Dynamic Services CMS
  const [services, setServices] = useState<ServiceItem[]>(() => {
    if (!import.meta.env.DEV) return [];
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SERVICES);
      return saved ? JSON.parse(saved) : INITIAL_SERVICES;
    } catch {
      return INITIAL_SERVICES;
    }
  });
  const servicesRef = useRef(services);
  useEffect(() => {
    servicesRef.current = services;
  }, [services]);

  // Dynamic Offers CMS
  const [offers, setOffers] = useState<OfferItem[]>(() => {
    if (!import.meta.env.DEV) return [];
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.OFFERS);
      return saved ? JSON.parse(saved) : INITIAL_OFFERS;
    } catch {
      return INITIAL_OFFERS;
    }
  });
  const offersRef = useRef(offers);
  useEffect(() => {
    offersRef.current = offers;
  }, [offers]);

  // Dynamic Site Content CMS
  const [siteContent, setSiteContent] = useState<SiteContent>(() => {
    if (!import.meta.env.DEV) return INITIAL_SITE_CONTENT;
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SITE_CONTENT);
      return saved ? JSON.parse(saved) : INITIAL_SITE_CONTENT;
    } catch {
      return INITIAL_SITE_CONTENT;
    }
  });

  const [providers, setProviders] = useState<ServiceProvider[]>(() => import.meta.env.DEV ? INITIAL_PROVIDERS : []);
  const [properties, setProperties] = useState<PropertyListing[]>([]);
  const [propertyLoadStatus, setPropertyLoadStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [propertyLoadAttempt, setPropertyLoadAttempt] = useState(0);
  const retryPropertyLoad = () => setPropertyLoadAttempt((attempt) => attempt + 1);

  useEffect(() => {
    let active = true;
    const endpoint = currentUser?.role === 'admin' ? '/api/properties/admin' : '/api/properties';
    setPropertyLoadStatus('loading');
    fetch(endpoint, { credentials: 'same-origin', cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Property inventory request failed.');
        const payload = await response.json();
        if (!Array.isArray(payload?.properties)) throw new Error('Property inventory response was invalid.');
        if (active) {
          setProperties(payload.properties);
          setPropertyLoadStatus('loaded');
        }
      })
      .catch(() => {
        if (active) setPropertyLoadStatus('error');
      });
    return () => { active = false; };
  }, [currentUser?.id, currentUser?.role, propertyLoadAttempt]);
  const fetchPropertyLeadPage = async (cursor: { createdAt: string; id: string } | null, replace: boolean, isActive?: () => boolean, lockRequest = true): Promise<void> => {
    const requestAdminId = currentUser?.role === 'admin' ? currentUser.id : null;
    const requestIsActive = isActive || (() => requestAdminId !== null && activeAdminUserIdRef.current === requestAdminId);
    if (requestAdminId === null || !requestIsActive() || (lockRequest && propertyLeadsRequestRef.current)) return;
    if (lockRequest) propertyLeadsRequestRef.current = true;
    setPropertyLeadsLoading(true);
    try {
      const params = new URLSearchParams({ limit: '200' });
      if (cursor) {
        params.set('beforeCreatedAt', cursor.createdAt);
        params.set('beforeId', cursor.id);
      }
      const response = await fetch(`/api/properties/enquiries/admin?${params.toString()}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(payload?.enquiries)) {
        throw new Error(payload?.error || 'Unable to load property enquiries.');
      }
      if (!requestIsActive()) return;
      const databaseLeads: TelegramLead[] = payload.enquiries.map((row: any) => ({
        id: row.id,
        source: row.source === 'ai_chat' ? 'ai_chat' : row.source === 'contact_form' ? 'contact_form' : 'property_marketplace',
        telegramChatId: '',
        name: row.name || 'Website enquiry',
        phone: row.phone || '',
        serviceRequired: row.service_required || 'Property enquiry',
        location: row.location || '',
        budget: row.budget || 'Price on Request',
        status: row.status === 'Contacted' || row.status === 'Qualified' || row.status === 'Converted' || row.status === 'Closed' ? row.status : 'New',
        assignedTo: typeof row.assigned_to === 'string' ? row.assigned_to : undefined,
        assignedToName: typeof row.assigned_to_name === 'string' ? row.assigned_to_name : undefined,
        createdAt: row.created_at,
        chatHistory: Array.isArray(row.chat_history) ? row.chat_history.map((message: any) => ({
          sender: message.sender === 'admin' || message.sender === 'bot' ? message.sender : 'user',
          message: String(message.message || ''),
          timestamp: message.timestamp,
        })) : [],
      }));
      setLeads((previous) => {
        const existingIds = new Set(previous.map((lead) => lead.id));
        const uniquePage = databaseLeads.filter((lead) => !existingIds.has(lead.id));
        return replace
          ? [...databaseLeads, ...previous.filter((lead) => !databaseLeads.some((item) => item.id === lead.id))]
          : [...previous, ...uniquePage];
      });
      propertyLeadsCursorRef.current = payload.nextCursor
        && typeof payload.nextCursor.createdAt === 'string'
        && typeof payload.nextCursor.id === 'string'
        ? payload.nextCursor
        : null;
      setPropertyLeadsHasMore(payload.hasMore === true && Boolean(propertyLeadsCursorRef.current));
    } catch (error) {
      console.error('Admin property enquiries load failed:', error instanceof Error ? error.message : 'Unknown error');
    } finally {
      if (lockRequest) propertyLeadsRequestRef.current = false;
      if (requestIsActive()) setPropertyLeadsLoading(false);
    }
  };

  const loadMorePropertyLeads = async (): Promise<void> => {
    if (propertyLeadsLoading || propertyLeadsRequestRef.current || !propertyLeadsHasMore || !propertyLeadsCursorRef.current) return;
    await fetchPropertyLeadPage(propertyLeadsCursorRef.current, false);
  };

  useEffect(() => {
    if (currentUser?.role !== 'admin') {
      setPropertyLeadsHasMore(false);
      setPropertyLeadsLoading(false);
      propertyLeadsCursorRef.current = null;
      return;
    }
    let active = true;
    propertyLeadsCursorRef.current = null;
    void fetchPropertyLeadPage(null, true, () => active && activeAdminUserIdRef.current === currentUser.id, false);
    return () => { active = false; };
  }, [currentUser?.id, currentUser?.role]);


  const addProperty = async (property: Omit<PropertyListing, 'id' | 'createdAt' | 'updatedAt'>): Promise<PropertyListing> => {
    const response = await fetch('/api/properties', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ property }),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.property) throw new Error(payload?.error || 'Unable to create property.');
    setProperties((previous) => [payload.property, ...previous.filter((item) => item.id !== payload.property.id)]);
    return payload.property;
  };

  const updateProperty = async (property: PropertyListing): Promise<PropertyListing> => {
    const response = await fetch(`/api/properties/${encodeURIComponent(property.id)}`, {
      method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ property }),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.property) throw new Error(payload?.error || 'Unable to update property.');
    setProperties((previous) => previous.map((item) => item.id === property.id ? payload.property : item));
    return payload.property;
  };

  const deleteProperty = async (id: string): Promise<void> => {
    const response = await fetch(`/api/properties/${encodeURIComponent(id)}`, { method: 'DELETE', credentials: 'same-origin' });
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new Error(payload?.error || 'Unable to delete property.');
    setProperties((previous) => previous.filter((item) => item.id !== id));
  };

  const [bookings, setBookings] = useState<Booking[]>(() => {
    if (!import.meta.env.DEV) return [];
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.BOOKINGS);
      return saved ? JSON.parse(saved) : (import.meta.env.DEV ? INITIAL_BOOKINGS : []);
    } catch {
      return import.meta.env.DEV ? INITIAL_BOOKINGS : [];
    }
  });

  const [quotations, setQuotations] = useState<Quotation[]>(() => {
    if (!import.meta.env.DEV) return [];
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.QUOTATIONS);
      return saved ? JSON.parse(saved) : (import.meta.env.DEV ? INITIAL_QUOTATIONS : []);
    } catch {
      return import.meta.env.DEV ? INITIAL_QUOTATIONS : [];
    }
  });

  const [invoices, setInvoices] = useState<GSTInvoice[]>(() => {
    if (!import.meta.env.DEV) return [];
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.INVOICES);
      return saved ? JSON.parse(saved) : (import.meta.env.DEV ? INITIAL_INVOICES : []);
    } catch {
      return import.meta.env.DEV ? INITIAL_INVOICES : [];
    }
  });

  const [leads, setLeads] = useState<TelegramLead[]>(() => {
    if (!import.meta.env.DEV) return [];
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.LEADS);
      if (!saved) return import.meta.env.DEV ? sanitizeLocalPreviewLeads(INITIAL_TELEGRAM_LEADS) : [];
      const parsed: unknown = JSON.parse(saved);
      return sanitizeLocalPreviewLeads(parsed);
    } catch {
      return import.meta.env.DEV ? sanitizeLocalPreviewLeads(INITIAL_TELEGRAM_LEADS) : [];
    }
  });
  const [propertyLeadsHasMore, setPropertyLeadsHasMore] = useState(false);
  const [propertyLeadsLoading, setPropertyLeadsLoading] = useState(false);
  const propertyLeadsCursorRef = useRef<{ createdAt: string; id: string } | null>(null);
  const propertyLeadsRequestRef = useRef(false);

  const [aiSessions, setAiSessions] = useState<AIChatSession[]>(() => {
    if (!import.meta.env.DEV) return [];
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.AI_SESSIONS);
      return saved ? JSON.parse(saved) : (import.meta.env.DEV ? INITIAL_AI_SESSIONS : []);
    } catch {
      return import.meta.env.DEV ? INITIAL_AI_SESSIONS : [];
    }
  });

  const [payments, setPayments] = useState<PaymentRecord[]>(() => {
    if (!import.meta.env.DEV) return [];
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.PAYMENTS);
      return saved ? JSON.parse(saved) : (import.meta.env.DEV ? INITIAL_PAYMENTS : []);
    } catch {
      return import.meta.env.DEV ? INITIAL_PAYMENTS : [];
    }
  });

  useEffect(() => {
    if (currentUser?.role !== 'admin' && currentUser?.role !== 'provider' && currentUser?.role !== 'customer') return;
    const requestAdminId = currentUser.id;
    const requestRole = currentUser.role;
    let active = true;
    const isCurrent = () => active && currentUser?.id === requestAdminId && currentUser?.role === requestRole;
    void fetch('/api/workflows/snapshot', { credentials: 'same-origin', cache: 'no-store' })
      .then(async (response) => {
        const payload = await response.json().catch(() => null);
        if (!response.ok || !payload || !Array.isArray(payload.bookings)
          || !Array.isArray(payload.quotations) || !Array.isArray(payload.invoices)
          || !Array.isArray(payload.payments)) {
          throw new Error(payload?.error || 'Unable to load saved workflow records.');
        }
        if (!isCurrent()) return;
        const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
        const mapPaymentStatus = (value: unknown): PaymentStatus =>
          value === 'Paid' || value === 'Partially Paid' || value === 'Failed' || value === 'Refunded' || value === 'Unpaid' || value === 'Cancelled'
            ? value : 'Pending';
        const dbBookings: Booking[] = payload.bookings.map((row: any) => {
          const metadata = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
          const location = String(row.location || '');
          const budget = Number(metadata.budgetEstimate);
          const status: BookingStatus = ['Under Review','Quote Sent','Accepted','Scheduled','In Progress','Completed','Cancelled','Rejected','Awaiting Information'].includes(row.status)
            ? row.status : 'Requested';
          return {
            id: String(row.id), bookingNumber: String(row.booking_number || ''),
            bookingType: 'Service Booking', customerName: String(row.customer_name || ''),
            customerPhone: String(row.customer_phone || ''), customerEmail: String(row.customer_email || ''),
            customerAddress: location, serviceId: String(metadata.serviceId || row.service_id || ''),
            serviceName: String(row.service_name || ''), serviceCategory: String(metadata.serviceCategory || ''),
            serviceArea: location.toLowerCase().includes('noida') ? 'Noida' : '',
            preferredDate: row.scheduled_at ? String(row.scheduled_at).slice(0,10) : '',
            preferredTimeSlot: '', description: String(row.description || ''),
            ...(Number.isFinite(budget) && budget > 0 ? { budgetEstimate: budget } : {}),
            urgency: metadata.urgency === 'Urgent (Within 24 Hrs)' || metadata.urgency === 'Emergency' ? metadata.urgency : 'Standard',
            status, createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
            assignedProviderId: row.assigned_provider_id || undefined,
            assignedProviderName: row.assigned_provider_name || undefined,
            statusNotes: String(metadata.statusNotes || ''),
            progressPercentage: Number(metadata.progressPercentage || 0),
            ...(metadata.partnerSiteVisitProposal && typeof metadata.partnerSiteVisitProposal === 'object'
              && !Array.isArray(metadata.partnerSiteVisitProposal)
              ? { siteVisitProposal: metadata.partnerSiteVisitProposal as BookingSiteVisitProposal }
              : {}),
            ...(Array.isArray(metadata.siteVisitPhotos) ? {
              siteVisitPhotos: metadata.siteVisitPhotos.filter((photo: any) =>
                photo && typeof photo === 'object' && /^[0-9a-f-]{36}$/i.test(String(photo.id || ''))
                && ['image/jpeg', 'image/png', 'image/webp'].includes(String(photo.contentType))
                && Number.isInteger(Number(photo.size)) && Number(photo.size) > 0 && Number(photo.size) <= 5 * 1024 * 1024
                && typeof photo.uploadedAt === 'string' && typeof photo.uploadedBy === 'string'
              ).map((photo: any) => ({
                id: String(photo.id),
                contentType: photo.contentType as BookingSiteVisitPhoto['contentType'],
                size: Number(photo.size),
                caption: typeof photo.caption === 'string' ? photo.caption : '',
                uploadedAt: String(photo.uploadedAt),
                uploadedBy: String(photo.uploadedBy),
              })),
            } : {}),
            paymentStatus: mapPaymentStatus(row.payment_status),
            paidAmount: Number(row.paid_amount || 0), termsAccepted: false,
          };
        });
        const dbQuotations: Quotation[] = payload.quotations.map((row: any) => {
          const metadata = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
          const validStatus = ['Draft','Sent','Approved','Rejected','Expired'].includes(row.status) ? row.status : 'Draft';
          return {
            id: String(row.id), bookingId: String(row.booking_id || ''),
            quotationNumber: String(row.quote_number || ''),
            date: row.created_at ? new Date(row.created_at).toISOString().slice(0,10) : '',
            validUntil: row.valid_until ? new Date(row.valid_until).toISOString().slice(0,10) : '',
            customerName: String(metadata.customerName || ''), customerPhone: String(metadata.customerPhone || ''),
            customerEmail: String(metadata.customerEmail || ''), customerAddress: String(metadata.customerAddress || ''),
            serviceCategory: String(metadata.serviceCategory || ''),
            items: Array.isArray(metadata.items) ? metadata.items : Array.isArray(row.line_items) ? row.line_items : [],
            subtotal: Number(row.subtotal || 0), discount: Number(metadata.discount || 0),
            gstRate: Number(metadata.gstRate || 0),
            gstType: metadata.gstType === 'IGST' ? 'IGST' : 'CGST_SGST',
            cgstAmount: Number(metadata.cgstAmount || 0), sgstAmount: Number(metadata.sgstAmount || 0),
            igstAmount: Number(metadata.igstAmount || 0), grandTotal: Number(row.total || 0),
            terms: Array.isArray(metadata.terms) ? metadata.terms : [],
            status: validStatus, providerNotes: String(metadata.providerNotes || ''),
          };
        });
        const dbInvoices: GSTInvoice[] = payload.invoices.map((row: any) => {
          const metadata = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
          const placeOfSupply = String(metadata.placeOfSupply || '');
          return {
            id: String(row.id), invoiceNumber: String(row.invoice_number || ''),
            invoiceDate: row.issued_at ? new Date(row.issued_at).toISOString().slice(0,10) : '',
            dueDate: row.due_at ? new Date(row.due_at).toISOString().slice(0,10) : '',
            bookingId: row.booking_id || undefined, quotationId: row.quotation_id || undefined,
            placeOfSupply, stateCode: placeOfSupply.slice(0,2), reverseCharge: 'No',
            customerName: String(metadata.customerName || ''), customerPhone: String(metadata.customerPhone || ''),
            customerEmail: String(metadata.customerEmail || ''), customerAddress: String(metadata.customerAddress || ''),
            customerGstin: metadata.customerGstin || undefined, customerPan: metadata.customerPan || undefined,
            items: Array.isArray(metadata.invoiceItems) ? metadata.invoiceItems : [],
            taxableAmount: Number(row.subtotal || 0), totalCgst: Number(metadata.cgstAmount || 0),
            totalSgst: Number(metadata.sgstAmount || 0), totalIgst: Number(metadata.igstAmount || 0),
            grandTotal: Number(row.total || 0), amountInWords: String(metadata.amountInWords || ''),
            paymentStatus: mapPaymentStatus(row.payment_status), paymentMode: metadata.paymentMode || undefined,
            paymentDate: metadata.paymentDate || undefined, notes: String(row.notes || ''),
            paidAmount: Number(row.paid_amount ?? metadata.paidAmount ?? 0),
          };
        });
        const dbPayments: PaymentRecord[] = payload.payments.map((row: any) => ({
          id: String(row.id), receiptNumber: String(row.receipt_number || ''),
          bookingId: row.booking_id || undefined, bookingNumber: row.booking_number || undefined,
          invoiceId: row.invoice_id || undefined, invoiceNumber: row.invoice_number || undefined,
          customerName: String(row.customer_name || ''), customerPhone: String(row.customer_phone || ''),
          customerEmail: String(row.customer_email || ''), amount: Number(row.amount || 0),
          paymentPlan: 'Full Payment', paymentMode: String(row.payment_mode || 'Bank Transfer') as PaymentMode,
          status: mapPaymentStatus(row.status), transactionRef: row.transaction_reference || undefined,
          date: row.paid_at ? new Date(row.paid_at).toISOString().slice(0,10) : '',
          notes: String(row.metadata?.notes || ''), recordedBy: row.recorded_by || 'Admin',
          totalBillAmount: row.invoice_total !== null && row.invoice_total !== undefined && Number.isFinite(Number(row.invoice_total))
            ? Number(row.invoice_total) : undefined,
          balanceRemaining: row.invoice_total !== null && row.invoice_total !== undefined
            ? Math.max(0, Number(row.invoice_total) - Number(row.invoice_paid_amount ?? 0)) : undefined,
        }));
        const dbProviders: ServiceProvider[] = Array.isArray(payload.providers) ? payload.providers.map((row: any) => ({
          id: String(row.id), userId: row.user_id ? String(row.user_id) : undefined, name: String(row.display_name || ''),
          phone: String(row.phone || ''), email: String(row.email || ''),
          specialization: Array.isArray(row.specialties) ? row.specialties.map(String) : [],
          rating: 0, completedJobs: 0, activeJobs: 0, experienceYears: 0,
          status: row.status === 'active' ? 'Active' : 'Offline',
          panNumber: String(row.profile?.panNumber || ''),
          partnerType: ['vendor', 'technician', 'field_sales'].includes(String(row.profile?.partnerType)) ? row.profile.partnerType : undefined,
        })) : [];
        if (requestRole === 'customer') {
          // Customer snapshots are already scoped server-side by customer_user_id.
          // Replace browser cache data so unrelated local preview records cannot appear in the portal.
          setBookings(dbBookings);
          setQuotations(dbQuotations);
          setInvoices(dbInvoices);
          setPayments(dbPayments);
        } else {
          // The server snapshot is authoritative, including when there are zero providers.
          // Clear stale cached provider rows instead of leaving them visible in the admin/provider UI.
          if (Array.isArray(payload.providers)) setProviders(dbProviders);
          setBookings((previous) => [...dbBookings, ...previous.filter((item) => !uuidPattern.test(item.id))]);
          setQuotations((previous) => [...dbQuotations, ...previous.filter((item) => !uuidPattern.test(item.id))]);
          setInvoices((previous) => [...dbInvoices, ...previous.filter((item) => !uuidPattern.test(item.id))]);
          setPayments((previous) => [...dbPayments, ...previous.filter((item) => !uuidPattern.test(item.id))]);
        }
      })
      .catch((error) => {
        if (isCurrent()) console.error('Admin workflow hydration failed:', error instanceof Error ? error.message : 'Unknown error');
      });
    return () => { active = false; };
  }, [currentUser?.id, currentUser?.role]);

  useEffect(() => {
    if (currentUser?.role !== 'customer' || typeof window === 'undefined') return;
    const orderId = new URLSearchParams(window.location.search).get('cashfree_order_id');
    if (!orderId) return;
    let active = true;
    let retryTimer: number | undefined;
    let resolveRetry: (() => void) | undefined;

    const verifyReturnedOrder = async () => {
      // Gateway settlement can lag behind the browser redirect. Retry only an explicitly
      // Pending order; never treat an unverified result or an HTTP error as a payment.
      for (let attempt = 0; attempt < CASHFREE_RETURN_MAX_ATTEMPTS && active; attempt += 1) {
        try {
          const response = await fetch(`/api/cashfree/verify/${encodeURIComponent(orderId)}`, {
            method: 'POST', credentials: 'same-origin', cache: 'no-store',
            headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}),
          });
          const payload = await response.json().catch(() => null);
          if (!active) return;
          const action = getCashfreeReturnAction(response.ok, payload, attempt);
          if (action === 'paid') {
            const url = new URL(window.location.href);
            url.searchParams.delete('cashfree_order_id');
            window.history.replaceState({}, '', url.toString());
            // Reload once after server verification so the portal rehydrates authoritative invoice/payment records.
            window.location.reload();
            return;
          }
          if (action === 'stop') return;
        } catch (error) {
          if (active) console.error('Cashfree return verification failed:', error instanceof Error ? error.message : 'Unknown error');
          return;
        }

        await new Promise<void>((resolve) => {
          resolveRetry = resolve;
          retryTimer = window.setTimeout(() => {
            retryTimer = undefined;
            resolveRetry = undefined;
            resolve();
          }, CASHFREE_RETURN_RETRY_DELAY_MS);
        });
      }
    };

    void verifyReturnedOrder();
    return () => {
      active = false;
      if (retryTimer !== undefined) {
        window.clearTimeout(retryTimer);
        retryTimer = undefined;
        resolveRetry?.();
        resolveRetry = undefined;
      }
    };
  }, [currentUser?.id, currentUser?.role]);

  const [settings, setSettings] = useState<AppSettings>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      const parsed = saved ? JSON.parse(saved) as AppSettings : OFFICIAL_COMPANY_DETAILS;
      // Production must not restore bank account details from browser storage.
      return sanitizeSettingsForBrowserStorage(parsed, import.meta.env.DEV);
    } catch {
      return sanitizeSettingsForBrowserStorage(OFFICIAL_COMPANY_DETAILS, import.meta.env.DEV);
    }
  });

  const adminSettingsHydratedRef = useRef(false);
  const [adminSettingsRevision, setAdminSettingsRevision] = useState(0);
  const [settingsPersistenceStatus, setSettingsPersistenceStatus] = useState<'idle' | 'loading' | 'ready' | 'saving' | 'saved' | 'error'>('idle');

  // Financial and statutory settings are hydrated only from the authenticated admin API.
  useEffect(() => {
    let active = true;
    adminSettingsHydratedRef.current = false;
    setAdminSettingsRevision(0);

    if (currentUser?.role !== 'admin') {
      setSettingsPersistenceStatus('idle');
      setSettings((previous) => sanitizeSettingsForBrowserStorage(previous, import.meta.env.DEV));
      return () => { active = false; };
    }

    // Clear the previous administrator's financial data immediately on account switch.
    // The next admin's values are restored only after this session's authenticated GET succeeds.
    setSettings((previous) => sanitizeSettingsForBrowserStorage(previous, false));
    setSettingsPersistenceStatus('loading');
    fetch('/api/admin/settings', { credentials: 'same-origin', cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Company settings could not be loaded.');
        return response.json();
      })
      .then((payload) => {
        if (!active) return;
        setSettings(payload?.settings
          ? sanitizeSettingsForBrowserStorage(payload.settings as AppSettings, true)
          : OFFICIAL_COMPANY_DETAILS);
        adminSettingsHydratedRef.current = true;
        setSettingsPersistenceStatus('ready');
      })
      .catch((error) => {
        if (active) {
          adminSettingsHydratedRef.current = false;
          setSettingsPersistenceStatus('error');
          console.error('Admin company settings load failed:', error instanceof Error ? error.message : 'Unknown error');
        }
      });

    return () => { active = false; };
  }, [currentUser?.id, currentUser?.role]);

  // Serialize writes: aborting fetch in the browser does not guarantee the server
  // stopped processing an already-received PUT, so overlapping writes could persist out of order.
  const adminSettingsSaveQueueRef = useRef<Promise<void>>(Promise.resolve());

  // Persist only explicit admin edits; never auto-save initial defaults or browser cache hydration.
  useEffect(() => {
    if (adminSettingsRevision === 0 || currentUser?.role !== 'admin' || !adminSettingsHydratedRef.current) return;
    let active = true;
    const savingAdminId = currentUser.id;
    const timeout = window.setTimeout(() => {
      if (!active || activeAdminUserIdRef.current !== savingAdminId) return;
      setSettingsPersistenceStatus('saving');
      const requestBody = JSON.stringify({ settings });
      adminSettingsSaveQueueRef.current = adminSettingsSaveQueueRef.current
        .catch(() => undefined)
        .then(async () => {
          // A queued write from a previous session must never run with a later user's cookie.
          if (!active || activeAdminUserIdRef.current !== savingAdminId) return;
          const response = await fetch('/api/admin/settings', {
            method: 'PUT',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json' },
            body: requestBody,
          });
          const payload = await response.json().catch(() => null);
          if (!response.ok) throw new Error(payload?.error || 'Company settings could not be saved.');
          if (active) setSettingsPersistenceStatus('saved');
        })
        .catch((error) => {
          if (active) {
            setSettingsPersistenceStatus('error');
            console.error('Admin company settings save failed:', error instanceof Error ? error.message : 'Unknown error');
          }
        });
    }, 500);

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [settings, adminSettingsRevision, currentUser?.id, currentUser?.role]);

  // Modals
  const [selectedInvoice, setSelectedInvoice] = useState<GSTInvoice | null>(null);
  const [selectedQuotation, setSelectedQuotation] = useState<Quotation | null>(null);
  const [isBookingModalOpen, setIsBookingModalOpen] = useState<boolean>(false);
  const [preselectedServiceId, setPreselectedServiceId] = useState<string | null>(null);
  const closeBookingModal = () => {
    setIsBookingModalOpen(false);
    setPreselectedServiceId(null);
  };
  const [isTelegramModalOpen, setIsTelegramModalOpen] = useState<boolean>(false);

  // Payment & Receipt States
  const [activePaymentModal, setActivePaymentModal] = useState<{
    isOpen: boolean;
    idempotencyKey: string;
    booking?: Booking;
    invoice?: GSTInvoice;
    quotation?: Quotation;
  } | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<PaymentRecord | null>(null);

  const openPaymentModal = (opts: { booking?: Booking; invoice?: GSTInvoice; quotation?: Quotation }) => {
    setActivePaymentModal({ isOpen: true, idempotencyKey: crypto.randomUUID(), ...opts });
  };

  const closePaymentModal = () => {
    setActivePaymentModal(null);
  };

  // Legal Modal States
  const [isLegalModalOpen, setIsLegalModalOpen] = useState<boolean>(false);
  const [legalModalTab, setLegalModalTab] = useState<'privacy' | 'terms' | 'payment'>('privacy');

  const openLegalModal = (tab: 'privacy' | 'terms' | 'payment' = 'privacy') => {
    setLegalModalTab(tab);
    setIsLegalModalOpen(true);
  };

  // Sync with LocalStorage
  useEffect(() => {
    if (import.meta.env.DEV) persistJsonToBrowserStorage(() => window.localStorage, STORAGE_KEYS.PAYMENTS, payments);
  }, [payments]);
  useEffect(() => {
    if (import.meta.env.DEV) return;
    // Remove legacy production browser caches; operational records are loaded only from authenticated APIs.
    removeBrowserStorageItems(() => window.localStorage, [
      STORAGE_KEYS.BOOKINGS, STORAGE_KEYS.QUOTATIONS, STORAGE_KEYS.INVOICES,
      STORAGE_KEYS.LEADS, STORAGE_KEYS.PAYMENTS, STORAGE_KEYS.AI_SESSIONS,
    ]);
  }, []);

  useEffect(() => {
    // Remove legacy browser-stored identity and plaintext demo-account data.
    removeBrowserStorageItems(() => window.localStorage, [
      STORAGE_KEYS.AUTH_USER, STORAGE_KEYS.USERS, STORAGE_KEYS.ROLE,
    ]);
    let active = true;
    const authVersion = authStateVersionRef.current;
    fetch('/api/auth/me', { credentials: 'same-origin', cache: 'no-store' })
      .then(async (response) => response.ok ? response.json() : null)
      .then((payload) => {
        if (!active || authVersion !== authStateVersionRef.current || !payload?.user) return;
        const serverUser = payload.user as Omit<UserAccount, 'password'>;
        const user: UserAccount = { ...serverUser, password: '' };
        setCurrentUser(user);
        setRoleState(user.role);
        setUsers((previous) => [user, ...previous.filter((item) => item.id !== user.id)]);
        if (user.role === 'admin') {
          fetch('/api/admin/users', { credentials: 'same-origin' })
            .then(async (response) => response.ok ? response.json() : null)
            .then((data) => {
              if (active && authVersion === authStateVersionRef.current && Array.isArray(data?.users)) {
                setUsers(data.users.map((item: Omit<UserAccount, 'password'>) => ({ ...item, password: '' })));
              }
            })
            .catch(() => undefined);
        }
      })
      .catch(() => {
        // No active session or temporary network issue: remain signed out.
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/cms', { credentials: 'same-origin', cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('CMS content could not be loaded.');
        return response.json();
      })
      .then((payload) => {
        if (!active) return;
        let loadedServices = services;
        let loadedOffers = offers;
        let loadedSiteContent = siteContent;
        if (payload?.bundle) {
          const bundle = payload.bundle as { services?: ServiceItem[]; offers?: OfferItem[]; siteContent?: Partial<SiteContent> };
          if (Array.isArray(bundle.services)) loadedServices = bundle.services;
          if (Array.isArray(bundle.offers)) loadedOffers = bundle.offers;
          if (bundle.siteContent && typeof bundle.siteContent === 'object') {
            loadedSiteContent = { ...siteContent, ...bundle.siteContent };
          }
        } else {
          // No approved public bundle exists: never expose or publish local demo catalogue data.
          loadedServices = [];
          loadedOffers = [];
          loadedSiteContent = INITIAL_SITE_CONTENT;
        }
        servicesRef.current = loadedServices;
        setServices(loadedServices);
        offersRef.current = loadedOffers;
        setOffers(loadedOffers);
        setSiteContent(loadedSiteContent);
        // Treat the server response as the saved baseline so login/hydration alone
        // cannot trigger a redundant PUT. Failed edits remain eligible for retry.
        lastPersistedCmsPayloadRef.current = serializeCmsBundle({
          services: loadedServices,
          offers: loadedOffers,
          siteContent: loadedSiteContent as unknown as Record<string, unknown>,
        });
        // Clear a prior load error after a successful retry; only a successful CMS response unlocks admin persistence.
        setCmsSaveStatus('idle');
        setCmsSaveError('');
        setCmsLoaded(true);
      })
      .catch((error) => {
        if (active) {
          setCmsSaveStatus('error');
          setCmsSaveError(error instanceof Error ? error.message : 'CMS content could not be loaded.');
        }
      });
    return () => { active = false; };
  }, [cmsLoadAttempt]);

  useEffect(() => {
    if (!cmsLoaded || currentUser?.role !== 'admin') return;

    const savingAdminId = currentUser.id;
    const version = ++cmsSaveVersion.current;
    const payload = serializeCmsBundle({
      services,
      offers,
      siteContent: siteContent as unknown as Record<string, unknown>,
    });
    if (!hasCmsBundleChanged(payload, lastPersistedCmsPayloadRef.current)) return;
    const controller = new AbortController();
    let active = true;
    setCmsSaveStatus('saving');
    setCmsSaveError('');

    const debounce = window.setTimeout(() => {
      cmsSaveQueue.current = cmsSaveQueue.current
        .catch(() => undefined)
        .then(async () => {
          // A queued save must never run under a different admin session or after
          // a newer CMS edit has superseded this snapshot.
          if (!active || activeAdminUserIdRef.current !== savingAdminId || version !== cmsSaveVersion.current) return;
          const response = await fetch('/api/cms', {
            method: 'PUT',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: payload,
            signal: controller.signal,
          });
          if (!response.ok) {
            const result = await response.json().catch(() => ({}));
            throw new Error(result?.error || 'CMS save failed');
          }
          if (active && activeAdminUserIdRef.current === savingAdminId && version === cmsSaveVersion.current) {
            lastPersistedCmsPayloadRef.current = payload;
            setCmsSaveStatus('saved');
            setCmsSaveError('');
          }
        })
        .catch((error) => {
          if (active && activeAdminUserIdRef.current === savingAdminId && version === cmsSaveVersion.current && !controller.signal.aborted) {
            setCmsSaveStatus('error');
            setCmsSaveError(error instanceof Error ? error.message : 'CMS save failed. Please retry.');
          }
        });
    }, 500);

    return () => {
      active = false;
      window.clearTimeout(debounce);
      controller.abort();
    };
  }, [cmsLoaded, currentUser?.id, currentUser?.role, services, offers, siteContent, cmsSaveRetry]);

  useEffect(() => {
    if (import.meta.env.DEV) persistJsonToBrowserStorage(() => window.localStorage, STORAGE_KEYS.SERVICES, services);
  }, [services]);

  useEffect(() => {
    if (import.meta.env.DEV) persistJsonToBrowserStorage(() => window.localStorage, STORAGE_KEYS.OFFERS, offers);
  }, [offers]);

  useEffect(() => {
    if (import.meta.env.DEV) persistJsonToBrowserStorage(() => window.localStorage, STORAGE_KEYS.SITE_CONTENT, siteContent);
  }, [siteContent]);

  useEffect(() => {
    if (import.meta.env.DEV) persistJsonToBrowserStorage(() => window.localStorage, STORAGE_KEYS.BOOKINGS, bookings);
  }, [bookings]);

  useEffect(() => {
    if (import.meta.env.DEV) persistJsonToBrowserStorage(() => window.localStorage, STORAGE_KEYS.QUOTATIONS, quotations);
  }, [quotations]);

  useEffect(() => {
    if (import.meta.env.DEV) persistJsonToBrowserStorage(() => window.localStorage, STORAGE_KEYS.INVOICES, invoices);
  }, [invoices]);

  useEffect(() => {
    // Production workflow and lead data stays server-backed, never in browser storage.
    if (import.meta.env.DEV) persistJsonToBrowserStorage(() => window.localStorage, STORAGE_KEYS.LEADS, sanitizeLocalPreviewLeads(leads));
  }, [leads]);

  useEffect(() => {
    if (import.meta.env.DEV) persistJsonToBrowserStorage(() => window.localStorage, STORAGE_KEYS.AI_SESSIONS, aiSessions);
  }, [aiSessions]);

  useEffect(() => {
    // Financial account details stay in memory in production, not browser storage.
    // Storage can be disabled or full; a failed cache write must not crash the app.
    persistSettingsToBrowserStorage(() => window.localStorage, STORAGE_KEYS.SETTINGS, settings, import.meta.env.DEV);
  }, [settings]);

  // Auth Operations: server-issued HttpOnly session cookie is the source of truth.
  const login = async (email: string, password: string, requiredRole?: UserRole) => {
    const authVersion = ++authStateVersionRef.current;
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, requiredRole }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload?.user) {
        return { success: false, message: payload?.error || 'Authentication failed. Please verify your credentials.' };
      }
      if (authVersion !== authStateVersionRef.current) return { success: false, message: 'Authentication state changed. Please try again.' };
      const serverUser = payload.user as Omit<UserAccount, 'password'>;
      const user: UserAccount = { ...serverUser, password: '' };
      setUsers((previous) => [user, ...previous.filter((item) => item.id !== user.id)]);
      setCurrentUser(user);
      setRole(user.role);
      if (user.role === 'admin') {
        const usersResponse = await fetch('/api/admin/users', { credentials: 'same-origin' });
        const usersPayload = await usersResponse.json().catch(() => ({}));
        if (authVersion === authStateVersionRef.current && usersResponse.ok && Array.isArray(usersPayload?.users)) {
          setUsers(usersPayload.users.map((item: Omit<UserAccount, 'password'>) => ({ ...item, password: '' })));
        }
      }
      return { success: true, user };
    } catch {
      return { success: false, message: 'Unable to reach the authentication service. Please try again.' };
    }
  };

  const updateOwnProfile = async (profile: { name: string; phone: string; companyName?: string; avatarPreset?: ProfileAvatarPreset }): Promise<UserAccount> => {
    const editingUserId = currentUser?.id;
    const editingAuthVersion = authStateVersionRef.current;
    if (!editingUserId || (currentUser?.role !== 'customer' && currentUser?.role !== 'provider')) {
      throw new Error('Only signed-in customer and provider accounts can edit their profile.');
    }
    const response = await fetch('/api/auth/profile', {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profile),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload?.user) {
      throw new Error(payload?.error || 'Unable to update profile.');
    }
    if (authStateVersionRef.current !== editingAuthVersion) {
      throw new Error('Account changed while the profile was being saved. Please refresh and try again.');
    }
    const updatedUser: UserAccount = { ...payload.user, password: '' };
    setCurrentUser((previous) => previous?.id === editingUserId ? updatedUser : previous);
    setUsers((previous) => previous.map((item) => item.id === editingUserId ? updatedUser : item));
    return updatedUser;
  };

  const logout = async () => {
    ++authStateVersionRef.current;
    let response: Response;
    try {
      response = await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
    } catch {
      throw new Error('Unable to reach the authentication service. Your session is still active; please try again.');
    }
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload?.error || 'Logout could not be completed. Your session is still active; please try again.');
    }
    // Drop admin-only financial settings as part of the confirmed logout transition,
    // rather than waiting for the role-change effect to run on the next render.
    adminSettingsHydratedRef.current = false;
    setAdminSettingsRevision(0);
    setSettingsPersistenceStatus('idle');
    setSettings((previous) => sanitizeSettingsForBrowserStorage(previous, import.meta.env.DEV));
    setCurrentUser(null);
    setRole('customer');
    setUsers([]);
    setProviders(import.meta.env.DEV ? INITIAL_PROVIDERS : []);
    setBookings(import.meta.env.DEV ? INITIAL_BOOKINGS : []);
    setQuotations(import.meta.env.DEV ? INITIAL_QUOTATIONS : []);
    setInvoices(import.meta.env.DEV ? INITIAL_INVOICES : []);
    setLeads(import.meta.env.DEV ? sanitizeLocalPreviewLeads(INITIAL_TELEGRAM_LEADS) : []);
    setPayments(import.meta.env.DEV ? INITIAL_PAYMENTS : []);
    setAiSessions(import.meta.env.DEV ? INITIAL_AI_SESSIONS : []);
    setActiveNav('home');
  };

  const registerCustomer = async (data: {
    name: string;
    email: string;
    password: string;
    phone: string;
    address?: string;
    companyName?: string;
    gstin?: string;
  }) => {
    const authVersion = ++authStateVersionRef.current;
    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload?.user) {
        return { success: false, message: payload?.error || 'Registration failed.' };
      }
      if (authVersion !== authStateVersionRef.current) return { success: false, message: 'Authentication state changed. Please try again.' };
      const serverUser = payload.user as Omit<UserAccount, 'password'>;
      const user: UserAccount = { ...serverUser, password: '' };
      setUsers((previous) => [user, ...previous.filter((item) => item.id !== user.id)]);
      setCurrentUser(user);
      setRole('customer');
      return { success: true, user };
    } catch {
      return { success: false, message: 'Unable to reach the registration service. Please try again.' };
    }
  };

  const addUser = async (userData: Omit<UserAccount, 'id' | 'createdAt'>) => {
    const response = await fetch('/api/admin/users', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(userData),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload?.user) throw new Error(payload?.error || 'Unable to create user account.');
    const user: UserAccount = { ...payload.user, password: '' };
    setUsers((previous) => [user, ...previous.filter((item) => item.id !== user.id)]);
    if (user.role === 'provider') {
      // Do not fabricate a provider-profile ID from the login-account ID.
      // The database may generate a distinct service_providers.id; wait for the
      // authoritative workflow snapshot before exposing this profile for assignment.

      try {
        const snapshotResponse = await fetch('/api/workflows/snapshot', { credentials: 'same-origin', cache: 'no-store' });
        const snapshot = await snapshotResponse.json().catch(() => null);
        if (snapshotResponse.ok && Array.isArray(snapshot?.providers)) {
          const dbProviders: ServiceProvider[] = snapshot.providers.map((row: any) => ({
            id: String(row.id), userId: row.user_id ? String(row.user_id) : undefined, name: String(row.display_name || ''),
            phone: String(row.phone || ''), email: String(row.email || ''),
            specialization: Array.isArray(row.specialties) ? row.specialties.map(String) : [],
            rating: 0, completedJobs: 0, activeJobs: 0, experienceYears: 0,
            status: row.status === 'active' ? 'Active' : 'Offline',
            panNumber: String(row.profile?.panNumber || ''),
            partnerType: ['vendor', 'technician', 'field_sales'].includes(String(row.profile?.partnerType)) ? row.profile.partnerType : undefined,
          }));
          // The server snapshot is authoritative, including an empty result.
          setProviders(dbProviders);
        }
      } catch {
        // Keep the committed provider in local UI state; the next snapshot load can reconcile it.
      }
    }
    return user;
  };

  const updateUserStatus = async (id: string, status: UserAccount['status']) => {
    const response = await fetch(`/api/admin/users/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload?.user) throw new Error(payload?.error || 'Unable to update account status.');
    const user: UserAccount = { ...payload.user, password: '' };
    setUsers((previous) => previous.map((item) => item.id === id ? user : item));
    if (user.role === 'provider') {
      setProviders((previous) => previous.map((provider) => provider.userId === id
        ? { ...provider, status: user.status === 'Active' ? 'Active' : 'Offline' }
        : provider));
    }
  };

  const updateUserPartnerType = async (id: string, partnerType: NonNullable<UserAccount['partnerType']>) => {
    const response = await fetch(`/api/admin/users/${encodeURIComponent(id)}/partner-type`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ partnerType }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload?.user) throw new Error(payload?.error || 'Unable to update KlickKar Partner type.');
    const user: UserAccount = { ...payload.user, password: '' };
    setUsers((previous) => previous.map((item) => item.id === id ? user : item));
    setProviders((previous) => previous.map((provider) => provider.userId === id
      ? { ...provider, partnerType }
      : provider));
  };

  const resetUserPassword = async (id: string, newPassword: string) => {
    const response = await fetch(`/api/admin/users/${encodeURIComponent(id)}/password`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: newPassword }),
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload?.error || 'Unable to reset account password.');
    }
  };

  const deleteUser = async (id: string) => {
    const response = await fetch(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload?.error || 'Unable to disable user account.');
    }
    setUsers((previous) => previous.filter((item) => item.id !== id));
    setProviders((previous) => previous.filter((provider) => provider.userId !== id));
  };

  // Dynamic Service CRUD
  const addService = (serviceData: Omit<ServiceItem, 'id'>) => {
    const newService: ServiceItem = {
      ...serviceData,
      id: createUniqueServiceId(servicesRef.current),
    };
    servicesRef.current = addServiceWithinLimit(servicesRef.current, newService);
    setServices(servicesRef.current);
    return newService;
  };

  const importServiceDrafts = (drafts: ServiceItem[]) => {
    const result = importServiceDraftsWithinLimit(servicesRef.current, drafts);
    if (result.addedCount > 0) {
      servicesRef.current = result.services;
      setServices(servicesRef.current);
    }
    return result.addedCount;
  };

  const updateService = (updated: ServiceItem) => {
    servicesRef.current = servicesRef.current.map((service) => (service.id === updated.id ? updated : service));
    setServices(servicesRef.current);
  };

  const deleteService = (id: string) => {
    servicesRef.current = servicesRef.current.filter((service) => service.id !== id);
    setServices(servicesRef.current);
  };

  // Dynamic Offers CMS
  const addOffer = (offerData: Omit<OfferItem, 'id'>) => {
    const result = addOfferWithinLimit(offersRef.current, offerData);
    offersRef.current = result.offers;
    setOffers(offersRef.current);
    return result.added;
  };

  const updateOffer = (updated: OfferItem) => {
    offersRef.current = offersRef.current.map((offer) => (offer.id === updated.id ? updated : offer));
    setOffers(offersRef.current);
  };

  const deleteOffer = (id: string) => {
    offersRef.current = offersRef.current.filter((offer) => offer.id !== id);
    setOffers(offersRef.current);
  };

  const toggleOffer = (id: string) => {
    offersRef.current = offersRef.current.map((offer) => (
      offer.id === id ? { ...offer, active: !offer.active } : offer
    ));
    setOffers(offersRef.current);
  };

  // Dynamic Site Content CMS
  const updateSiteContent = (content: Partial<SiteContent>) => {
    setSiteContent((prev) => ({ ...prev, ...content }));
  };

  const openBookingForService = (serviceId: string) => {
    setPreselectedServiceId(serviceId);
    setIsBookingModalOpen(true);
  };

  // Add Booking
  const addBooking = (
    bookingData: Omit<Booking, 'id' | 'bookingNumber' | 'createdAt' | 'status' | 'paymentStatus' | 'paidAmount' | 'termsAccepted' | 'bookingType'> & {
      bookingType?: BookingType;
      paymentStatus?: PaymentStatus;
      paidAmount?: number;
      paymentMode?: PaymentMode;
      paymentPlan?: PaymentPlanType;
      termsAccepted?: boolean;
    }
  ): Booking => {
    const nextNum = 100 + bookings.length + 1;
    const newBooking: Booking = {
      ...bookingData,
      id: `bk-${Date.now()}`,
      bookingNumber: `KK-BK-2026-${String(nextNum).padStart(3, '0')}`,
      bookingType: bookingData.bookingType || 'Service Booking',
      createdAt: new Date().toISOString().split('T')[0],
      status: 'Requested',
      progressPercentage: 5,
      paymentStatus: bookingData.paymentStatus || 'Pending',
      paidAmount: bookingData.paidAmount || 0,
      paymentMode: bookingData.paymentMode,
      paymentPlan: bookingData.paymentPlan,
      termsAccepted: bookingData.termsAccepted ?? true,
    };

    setBookings((prev) => [newBooking, ...prev]);
    return newBooking;
  };

  // Payment Recording & Receipt Generation
  const recordPayment = async (
    paymentData: Omit<PaymentRecord, 'id' | 'receiptNumber'>
  ): Promise<PaymentRecord> => {
    if (!Number.isFinite(paymentData.amount) || paymentData.amount <= 0) {
      throw new Error('Payment amount must be a positive valid number.');
    }
    if (
      paymentData.totalBillAmount !== undefined &&
      (!Number.isFinite(paymentData.totalBillAmount) || paymentData.totalBillAmount <= 0)
    ) {
      throw new Error('Bill total must be a positive valid number.');
    }

    const normalizedTransactionRef = paymentData.transactionRef?.trim().toLowerCase() || '';
    if (normalizedTransactionRef && payments.some((record) =>
      record.transactionRef?.trim().toLowerCase() === normalizedTransactionRef
    )) {
      throw new Error('This transaction reference is already recorded. Check the payment history before adding it again.');
    }

    const isSettledPayment =
      paymentData.status === 'Paid' || paymentData.status === 'Partially Paid';

    const linkedBooking = paymentData.bookingId
      ? bookings.find((booking) => booking.id === paymentData.bookingId)
      : undefined;
    if (paymentData.bookingId && !linkedBooking) {
      throw new Error('The linked booking could not be found.');
    }
    if (isSettledPayment && linkedBooking && paymentData.totalBillAmount !== undefined) {
      const alreadyPaid = linkedBooking.paidAmount ?? 0;
      if (!Number.isFinite(alreadyPaid) || alreadyPaid < 0) {
        throw new Error('The linked booking has an invalid paid balance.');
      }
      if (exceedsOutstandingBalance(paymentData.amount, paymentData.totalBillAmount, alreadyPaid)) {
        throw new Error('Payment exceeds the outstanding booking balance.');
      }
    }

    const linkedInvoice = paymentData.invoiceId
      ? invoices.find((invoice) => invoice.id === paymentData.invoiceId)
      : undefined;
    if (paymentData.invoiceId && !linkedInvoice) {
      throw new Error('The linked invoice could not be found.');
    }
    if (isSettledPayment && linkedInvoice) {
      if (!Number.isFinite(linkedInvoice.grandTotal) || linkedInvoice.grandTotal <= 0) {
        throw new Error('The linked invoice has an invalid total.');
      }
      const alreadyPaid = linkedInvoice.paidAmount ?? 0;
      if (exceedsOutstandingBalance(paymentData.amount, linkedInvoice.grandTotal, alreadyPaid)) {
        throw new Error('Payment exceeds the outstanding invoice balance.');
      }
    }

    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (paymentData.paymentMode === 'Pay Now (Online)') {
      throw new Error('Online payment gateway is not connected. No payment has been charged or recorded.');
    }
    if (paymentData.invoiceId && uuidPattern.test(paymentData.invoiceId)) {
      if (currentUser?.role !== 'admin') throw new Error('Only an authenticated admin can record an offline payment until a verified payment gateway is connected.');
      const response = await fetch('/api/workflows/payments', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceId: paymentData.invoiceId, amount: paymentData.amount,
          paymentMode: paymentData.paymentMode, transactionReference: paymentData.transactionRef || '',
          idempotencyKey: paymentData.idempotencyKey || crypto.randomUUID(), status: 'Paid',
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.payment) throw new Error(payload?.error || 'Unable to record confirmed payment.');
      const row = payload.payment;
      const newRecord: PaymentRecord = {
        ...paymentData, id: String(row.id), receiptNumber: String(row.receipt_number), idempotencyKey: paymentData.idempotencyKey,
        transactionRef: row.transaction_reference || paymentData.transactionRef || '',
        status: 'Paid',
      };
      setPayments((previous) => [newRecord, ...previous.filter((item) => item.id !== newRecord.id)]);
      const invoiceStatus: PaymentStatus = payload.invoicePaymentStatus === 'Paid' ? 'Paid' : 'Partially Paid';
      setInvoices((previous) => previous.map((invoice) => invoice.id === paymentData.invoiceId
        ? { ...invoice, paidAmount: Number(payload.invoicePaidAmount ?? ((invoice.paidAmount || 0) + paymentData.amount)),
          paymentStatus: invoiceStatus, paymentMode: paymentData.paymentMode, paymentDate: paymentData.date } : invoice));
      if (paymentData.bookingId) setBookings((previous) => previous.map((booking) => booking.id === paymentData.bookingId
        ? { ...booking, paidAmount: Number(payload.bookingPaidAmount ?? ((booking.paidAmount || 0) + paymentData.amount)),
          paymentStatus: payload.bookingPaymentStatus === 'Paid' ? 'Paid' : 'Partially Paid',
          paymentMode: paymentData.paymentMode, paymentPlan: paymentData.paymentPlan } : booking));
      return newRecord;
    }
    if (paymentData.bookingId && uuidPattern.test(paymentData.bookingId) && !paymentData.invoiceId) {
      throw new Error('Create an official invoice before recording a database-backed payment. Booking estimates are not payable totals.');
    }

    const nextNum = 100 + payments.length + 1;
    const newRecord: PaymentRecord = {
      ...paymentData,
      transactionRef: paymentData.transactionRef?.trim() || '',
      id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      receiptNumber: `KK-REC-2026-${String(nextNum).padStart(3, '0')}`,
    };

    setPayments((prev) => [newRecord, ...prev]);

    // Only successful payments may change booking balances.
    if (isSettledPayment && paymentData.bookingId) {
      setBookings((prev) =>
        prev.map((b) => {
          if (b.id !== paymentData.bookingId) return b;
          const newPaid = (b.paidAmount || 0) + paymentData.amount;
          // A booking budget is only an estimate, not an approved payable total.
          // Use an explicitly supplied bill total; otherwise keep the payment partial until an invoice defines the balance.
          const targetTotal = paymentData.totalBillAmount || 0;
          const newStatus: PaymentStatus =
            targetTotal > 0 && newPaid >= targetTotal ? 'Paid' : 'Partially Paid';
          return {
            ...b,
            paidAmount: newPaid,
            paymentStatus: newStatus,
            paymentMode: paymentData.paymentMode,
            paymentPlan: paymentData.paymentPlan,
          };
        })
      );
    }

    // Only successful payments may change invoice balances.
    if (isSettledPayment && paymentData.invoiceId) {
      setInvoices((prev) =>
        prev.map((inv) => {
          if (inv.id !== paymentData.invoiceId) return inv;
          const newPaid = (inv.paidAmount || 0) + paymentData.amount;
          const newStatus: PaymentStatus =
            newPaid >= inv.grandTotal ? 'Paid' : 'Partially Paid';
          return {
            ...inv,
            paidAmount: newPaid,
            paymentStatus: newStatus,
            paymentMode: paymentData.paymentMode,
            paymentDate: paymentData.date,
          };
        })
      );
    }

    return newRecord;
  };

  const updatePaymentStatus = (id: string, status: PaymentStatus, transactionRef?: string) => {
    const payment = payments.find((record) => record.id === id);
    if (!payment) throw new Error('Payment record not found. Refresh the payment list and try again.');

    const wasSuccessful = payment.status === 'Paid' || payment.status === 'Partially Paid';
    const isSuccessful = status === 'Paid' || status === 'Partially Paid';

    const normalizedTransactionRef = transactionRef?.trim().toLowerCase() || '';
    if (normalizedTransactionRef && payments.some((record) =>
      record.id !== id && record.transactionRef?.trim().toLowerCase() === normalizedTransactionRef
    )) {
      throw new Error('This transaction reference is already assigned to another payment record.');
    }

    if (wasSuccessful && !isSuccessful) {
      throw new Error('A recorded successful payment cannot be downgraded. Use the refund workflow so balances and audit history remain consistent.');
    }
    if (wasSuccessful && isSuccessful && status !== payment.status) {
      throw new Error('A successful payment record cannot be relabelled between Paid and Partially Paid. Record a separate adjustment or refund so the payment history remains accurate.');
    }

    if (!wasSuccessful && isSuccessful) {
      if (!Number.isFinite(payment.amount) || payment.amount <= 0) {
        throw new Error('Payment amount must be a positive valid number.');
      }

      const linkedInvoice = payment.invoiceId
        ? invoices.find((invoice) => invoice.id === payment.invoiceId)
        : undefined;
      if (payment.invoiceId && !linkedInvoice) {
        throw new Error('The linked invoice could not be found.');
      }
      if (linkedInvoice) {
        const alreadyPaid = linkedInvoice.paidAmount ?? 0;
        if (exceedsOutstandingBalance(payment.amount, linkedInvoice.grandTotal, alreadyPaid)) {
          throw new Error('Payment exceeds the outstanding invoice balance or the invoice total is invalid.');
        }
      }

      const linkedBooking = payment.bookingId
        ? bookings.find((booking) => booking.id === payment.bookingId)
        : undefined;
      if (payment.bookingId && !linkedBooking) {
        throw new Error('The linked booking could not be found.');
      }
      if (linkedBooking && payment.totalBillAmount !== undefined) {
        const alreadyPaid = linkedBooking.paidAmount ?? 0;
        if (!Number.isFinite(alreadyPaid) || alreadyPaid < 0) {
          throw new Error('The linked booking has an invalid paid balance.');
        }
        if (exceedsOutstandingBalance(payment.amount, payment.totalBillAmount, alreadyPaid)) {
          throw new Error('Payment exceeds the outstanding booking balance.');
        }
      }

      if (payment.bookingId) {
        setBookings((prev) => prev.map((booking) => {
          if (booking.id !== payment.bookingId) return booking;
          const paidAmount = (booking.paidAmount || 0) + payment.amount;
          const billTotal = payment.totalBillAmount || 0;
          return {
            ...booking,
            paidAmount,
            paymentStatus: billTotal > 0 && paidAmount >= billTotal ? 'Paid' : 'Partially Paid',
            paymentMode: payment.paymentMode,
            paymentPlan: payment.paymentPlan,
          };
        }));
      }

      if (linkedInvoice) {
        setInvoices((prev) => prev.map((invoice) => {
          if (invoice.id !== payment.invoiceId) return invoice;
          const paidAmount = (invoice.paidAmount || 0) + payment.amount;
          return {
            ...invoice,
            paidAmount,
            paymentStatus: paidAmount >= invoice.grandTotal ? 'Paid' : 'Partially Paid',
            paymentMode: payment.paymentMode,
            paymentDate: payment.date,
          };
        }));
      }
    }

    setPayments((prev) =>
      prev.map((record) => record.id === id
        ? {
            ...record,
            status,
            transactionRef: transactionRef !== undefined ? transactionRef : record.transactionRef,
          }
        : record
      )
    );
  };

  const updatePaymentTerms = (newTerms: Partial<PaymentTermsConfig>) => {
    setSettings((prev) => ({
      ...prev,
      paymentTerms: {
        ...prev.paymentTerms,
        ...newTerms,
      },
    }));
  };

  const updateBookingStatus = async (
    id: string,
    status: BookingStatus,
    notes?: string,
    progress?: number
  ): Promise<void> => {
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      const response = await fetch(`/api/workflows/bookings/${encodeURIComponent(id)}/status`, {
        method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, notes, progress }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.success) throw new Error(payload?.error || 'Unable to update booking status.');
      setBookings((previous) => previous.map((booking) => booking.id === id ? {
        ...booking, status: payload.status || status,
        statusNotes: payload.notes !== undefined ? payload.notes : notes ?? booking.statusNotes,
        progressPercentage: payload.progressPercentage !== null && payload.progressPercentage !== undefined
          ? payload.progressPercentage : progress ?? booking.progressPercentage,
      } : booking));
      return;
    }
    setBookings((prev) => prev.map((booking) => booking.id === id ? {
      ...booking, status,
      statusNotes: notes !== undefined ? notes : booking.statusNotes,
      progressPercentage: progress !== undefined ? progress : booking.progressPercentage,
    } : booking));
  };

  const proposeBookingSiteVisit = async (
    bookingId: string,
    proposalInput: { visitDate: string; timeSlot: string; notes?: string },
  ): Promise<void> => {
    if (!bookings.some((booking) => booking.id === bookingId)) {
      throw new Error('The assigned work order could not be found. Refresh and try again.');
    }
    let proposal: BookingSiteVisitProposal;
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(bookingId)) {
      const response = await fetch(`/api/workflows/bookings/${encodeURIComponent(bookingId)}/site-visit-proposal`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(proposalInput),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.success || !payload?.proposal) {
        throw new Error(payload?.error || 'Unable to submit the site visit proposal.');
      }
      proposal = payload.proposal as BookingSiteVisitProposal;
    } else {
      proposal = {
        ...proposalInput,
        notes: proposalInput.notes?.trim() || '',
        status: 'pending',
        requestedAt: new Date().toISOString(),
        requestedBy: currentUser?.id || '',
      };
    }
    setBookings((previous) => previous.map((booking) => booking.id === bookingId
      ? { ...booking, siteVisitProposal: proposal }
      : booking));
  };

  const uploadBookingSiteVisitPhoto = async (
    bookingId: string,
    file: File,
    caption = '',
  ): Promise<void> => {
    if (!bookings.some((booking) => booking.id === bookingId)) {
      throw new Error('The assigned work order could not be found. Refresh and try again.');
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(bookingId)) {
      throw new Error('Photo evidence uploads are available for saved bookings only.');
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      throw new Error('Choose a JPG, PNG, or WebP photo.');
    }
    if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
      throw new Error('Site visit photos must be 5 MB or smaller.');
    }
    if (caption.length > 240) throw new Error('Photo captions must be 240 characters or fewer.');

    const response = await fetch(`/api/workflows/bookings/${encodeURIComponent(bookingId)}/site-visit-photos`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': file.type,
        'X-Photo-Caption': encodeURIComponent(caption),
      },
      body: file,
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.success || !payload?.photo) {
      throw new Error(payload?.error || 'Unable to upload the site visit photo.');
    }
    const uploadedPhoto = payload.photo as BookingSiteVisitPhoto;
    setBookings((previous) => previous.map((booking) => booking.id === bookingId
      ? { ...booking, siteVisitPhotos: [...(booking.siteVisitPhotos || []), uploadedPhoto] }
      : booking));
  };

  const reviewBookingSiteVisitProposal = async (
    bookingId: string,
    decision: 'confirmed' | 'declined',
    notes = '',
  ): Promise<void> => {
    if (!bookings.some((booking) => booking.id === bookingId)) {
      throw new Error('The booking could not be found. Refresh and try again.');
    }
    let proposal: BookingSiteVisitProposal;
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(bookingId)) {
      const response = await fetch(`/api/workflows/bookings/${encodeURIComponent(bookingId)}/site-visit-proposal/review`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, notes }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.success || !payload?.proposal) {
        throw new Error(payload?.error || 'Unable to review the site visit proposal.');
      }
      proposal = payload.proposal as BookingSiteVisitProposal;
    } else {
      const current = bookings.find((booking) => booking.id === bookingId)?.siteVisitProposal;
      if (!current || current.status !== 'pending') throw new Error('There is no pending site visit proposal to review.');
      proposal = {
        ...current,
        status: decision,
        reviewedAt: new Date().toISOString(),
        reviewedBy: currentUser?.id || '',
        reviewNotes: notes,
      };
    }
    setBookings((previous) => previous.map((booking) => booking.id === bookingId
      ? { ...booking, siteVisitProposal: proposal }
      : booking));
  };

  const assignProviderToBooking = async (bookingId: string, providerId: string): Promise<void> => {
    if (!bookingId.trim()) throw new Error('Select a valid booking before changing its provider assignment.');
    const provider = providerId ? resolveAssignableProvider(providerId, providers, users) : undefined;
    if (providerId && !provider) throw new Error('The selected provider could not be found. Refresh the provider list and try again.');
    const bookingExists = bookings.some((booking) => booking.id === bookingId);
    if (!bookingExists) throw new Error('The selected booking could not be found. Refresh the booking list and try again.');
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(bookingId)) {
      if (providerId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(providerId)) {
        throw new Error('This provider is not linked to a database account. Create or refresh the provider account first.');
      }
      const response = await fetch(`/api/workflows/bookings/${encodeURIComponent(bookingId)}/assign-provider`, {
        method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerId: provider?.id || null }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.success) throw new Error(payload?.error || 'Unable to assign provider.');
      setBookings((previous) => previous.map((booking) => booking.id === bookingId ? {
        ...booking, assignedProviderId: payload.providerId || undefined,
        assignedProviderName: payload.providerName || undefined,
        status: payload.status || booking.status, statusNotes: payload.statusNotes || '',
      } : booking));
      return;
    }
    setBookings((prev) => prev.map((booking) => booking.id === bookingId ? {
      ...booking, assignedProviderId: provider?.id, assignedProviderName: provider?.name,
      status: provider && booking.status === 'Requested' ? 'Under Review' : booking.status,
      statusNotes: provider ? `Provider ${provider.name} assigned to this booking.` : 'Provider assignment cleared.',
    } : booking));
  };

  // Quotation Management
  const addQuotation = async (
    quoteData: Omit<Quotation, 'id' | 'quotationNumber' | 'date'>
  ): Promise<Quotation> => {
    const isDatabaseBooking = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(quoteData.bookingId);
    if (isDatabaseBooking) {
      if (currentUser?.role !== 'admin' && currentUser?.role !== 'provider') throw new Error('Only an authenticated admin or assigned provider can create a quotation.');
      const response = await fetch('/api/workflows/quotations', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(quoteData),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.quotation) throw new Error(payload?.error || 'Unable to save quotation.');
      const row = payload.quotation;
      const metadata = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
      const savedQuote: Quotation = {
        ...quoteData, id: String(row.id), quotationNumber: String(row.quote_number),
        date: row.created_at ? new Date(row.created_at).toISOString().slice(0,10) : new Date().toISOString().slice(0,10),
        validUntil: row.valid_until ? new Date(row.valid_until).toISOString().slice(0,10) : quoteData.validUntil,
        customerName: String(metadata.customerName || quoteData.customerName),
        customerPhone: String(metadata.customerPhone || quoteData.customerPhone),
        customerEmail: String(metadata.customerEmail || quoteData.customerEmail),
        customerAddress: String(metadata.customerAddress || quoteData.customerAddress),
        items: Array.isArray(metadata.items) ? metadata.items : quoteData.items,
        subtotal: Number(row.subtotal || quoteData.subtotal), grandTotal: Number(row.total || quoteData.grandTotal),
        status: row.status === 'Sent' ? 'Sent' : 'Draft',
      };
      setQuotations((previous) => [savedQuote, ...previous.filter((item) => item.id !== savedQuote.id)]);
      if (savedQuote.status === 'Sent') setBookings((previous) => previous.map((booking) => booking.id === savedQuote.bookingId
        ? { ...booking, quotationId: savedQuote.id, status: 'Quote Sent', progressPercentage: 25 } : booking));
      return savedQuote;
    }
    const nextNum = 100 + quotations.length + 1;
    const newQuote: Quotation = { ...quoteData, id: `quot-${Date.now()}`,
      quotationNumber: `KK-QT-2026-${String(nextNum).padStart(3, '0')}`,
      date: new Date().toISOString().split('T')[0] };
    setQuotations((prev) => [newQuote, ...prev]);
    if (quoteData.bookingId) setBookings((prev) => prev.map((b) => b.id === quoteData.bookingId
      ? { ...b, quotationId: newQuote.id, status: 'Quote Sent', progressPercentage: 25 } : b));
    return newQuote;
  };

  const approveQuotation = async (id: string): Promise<void> => {
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      const response = await fetch(`/api/workflows/quotations/${encodeURIComponent(id)}/approve`, {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}',
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || 'Unable to approve quotation.');
      setQuotations((previous) => previous.map((item) => item.id === id ? { ...item, status: 'Approved' } : item));
      const quote = quotations.find((item) => item.id === id);
      if (quote?.bookingId) setBookings((previous) => previous.map((booking) => booking.id === quote.bookingId
        ? { ...booking, status: 'Accepted', progressPercentage: 40,
          statusNotes: 'Customer approved the quotation. Ready to schedule fabrication & execution.' } : booking));
      return;
    }
    const quote = quotations.find((item) => item.id === id);
    if (!quote) throw new Error('Quotation not found. Refresh the quotation list and try again.');
    if (quote.status !== 'Sent') throw new Error('Only a sent quotation can be approved.');
    const today = new Date().toISOString().slice(0, 10);
    const validUntilDate = quote.validUntil && /^\d{4}-\d{2}-\d{2}$/.test(quote.validUntil)
      ? new Date(`${quote.validUntil}T00:00:00Z`) : null;
    if (!validUntilDate || !Number.isFinite(validUntilDate.getTime())
      || validUntilDate.toISOString().slice(0, 10) !== quote.validUntil || quote.validUntil < today) {
      setQuotations((prev) => prev.map((item) => item.id === id ? { ...item, status: 'Expired' } : item));
      throw new Error('This quotation has expired and cannot be approved.');
    }
    if (!Number.isFinite(quote.grandTotal) || quote.grandTotal <= 0 || !Array.isArray(quote.items) || !quote.items.length)
      throw new Error('Quotation cannot be approved until it has valid priced items and a positive total.');
    setQuotations((prev) => prev.map((item) => item.id === id ? { ...item, status: 'Approved' } : item));
    if (quote.bookingId) updateBookingStatus(quote.bookingId, 'Accepted',
      'Customer approved the quotation. Ready to schedule fabrication & execution.', 40);
  };

  const rejectQuotation = async (id: string): Promise<void> => {
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      const response = await fetch(`/api/workflows/quotations/${encodeURIComponent(id)}/reject`, {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}',
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || 'Unable to reject quotation.');
      setQuotations((previous) => previous.map((item) => item.id === id ? { ...item, status: 'Rejected' } : item));
      return;
    }
    const quote = quotations.find((item) => item.id === id);
    if (!quote) throw new Error('Quotation not found. Refresh the quotation list and try again.');
    if (quote.status !== 'Draft' && quote.status !== 'Sent') throw new Error('Only a draft or sent quotation can be rejected.');
    setQuotations((prev) => prev.map((item) => item.id === id ? { ...item, status: 'Rejected' } : item));
  };

  // GST Invoicing
  const createInvoiceFromBookingOrQuote = async (
    bookingId?: string,
    quotationId?: string,
    customData?: Partial<GSTInvoice>
  ): Promise<GSTInvoice> => {
    const quote = quotationId ? quotations.find((q) => q.id === quotationId) : undefined;
    const booking = bookingId ? bookings.find((b) => b.id === bookingId) : undefined;

    if (!bookingId && !quotationId && customData?.items?.length
      && currentUser?.role === 'admin') {
      const response = await fetch('/api/workflows/invoices/custom', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: customData.customerName, customerPhone: customData.customerPhone,
          customerEmail: customData.customerEmail, customerAddress: customData.customerAddress,
          customerGstin: customData.customerGstin, customerPan: customData.customerPan,
          placeOfSupply: customData.placeOfSupply, items: customData.items, notes: customData.notes,
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.invoice) throw new Error(payload?.error || 'Unable to save manual invoice.');
      const row = payload.invoice;
      const metadata = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
      const placeOfSupply = String(metadata.placeOfSupply || customData.placeOfSupply || '');
      const savedInvoice: GSTInvoice = {
        id: String(row.id), invoiceNumber: String(row.invoice_number),
        invoiceDate: row.issued_at ? new Date(row.issued_at).toISOString().slice(0,10) : new Date().toISOString().slice(0,10),
        dueDate: row.due_at ? new Date(row.due_at).toISOString().slice(0,10) : '',
        placeOfSupply, stateCode: placeOfSupply.slice(0,2), reverseCharge: 'No',
        customerName: String(metadata.customerName || customData.customerName || ''),
        customerPhone: String(metadata.customerPhone || customData.customerPhone || ''),
        customerEmail: String(metadata.customerEmail || customData.customerEmail || ''),
        customerAddress: String(metadata.customerAddress || customData.customerAddress || ''),
        customerGstin: metadata.customerGstin || undefined, customerPan: metadata.customerPan || undefined,
        items: Array.isArray(metadata.invoiceItems) ? metadata.invoiceItems : customData.items || [],
        taxableAmount: Number(row.subtotal || 0), totalCgst: Number(metadata.cgstAmount || 0),
        totalSgst: Number(metadata.sgstAmount || 0), totalIgst: Number(metadata.igstAmount || 0),
        grandTotal: Number(row.total || 0), amountInWords: numberToIndianWords(Number(row.total || 0)),
        paymentStatus: 'Unpaid', notes: String(row.notes || ''), paidAmount: 0,
      };
      setInvoices((previous) => [savedInvoice, ...previous.filter((item) => item.id !== savedInvoice.id)]);
      return savedInvoice;
    }

    if (quotationId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(quotationId)) {
      if (!customData?.placeOfSupply) throw new Error('Select the actual GST place of supply before creating the invoice.');
      const response = await fetch(`/api/workflows/invoices/from-quotation/${encodeURIComponent(quotationId)}`, {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ placeOfSupply: customData.placeOfSupply }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.invoice) throw new Error(payload?.error || 'Unable to create invoice.');
      const row = payload.invoice;
      const metadata = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
      const placeOfSupply = String(metadata.placeOfSupply || customData.placeOfSupply);
      const savedInvoice: GSTInvoice = {
        id: String(row.id), invoiceNumber: String(row.invoice_number),
        invoiceDate: row.issued_at ? new Date(row.issued_at).toISOString().slice(0,10) : new Date().toISOString().slice(0,10),
        dueDate: row.due_at ? new Date(row.due_at).toISOString().slice(0,10) : '',
        bookingId: row.booking_id || undefined, quotationId: row.quotation_id || undefined,
        placeOfSupply, stateCode: placeOfSupply.slice(0,2), reverseCharge: 'No',
        customerName: String(metadata.customerName || quote?.customerName || ''),
        customerPhone: String(metadata.customerPhone || quote?.customerPhone || ''),
        customerEmail: String(metadata.customerEmail || quote?.customerEmail || ''),
        customerAddress: String(metadata.customerAddress || quote?.customerAddress || ''),
        customerGstin: metadata.customerGstin || undefined, customerPan: metadata.customerPan || undefined,
        items: Array.isArray(metadata.invoiceItems) ? metadata.invoiceItems : [],
        taxableAmount: Number(row.subtotal || 0), totalCgst: Number(metadata.cgstAmount || 0),
        totalSgst: Number(metadata.sgstAmount || 0), totalIgst: Number(metadata.igstAmount || 0),
        grandTotal: Number(row.total || 0), amountInWords: numberToIndianWords(Number(row.total || 0)),
        paymentStatus: 'Unpaid', notes: String(row.notes || ''), paidAmount: 0,
      };
      setInvoices((previous) => [savedInvoice, ...previous.filter((item) => item.id !== savedInvoice.id)]);
      if (savedInvoice.bookingId) setBookings((previous) => previous.map((item) => item.id === savedInvoice.bookingId
        ? { ...item, invoiceId: savedInvoice.id } : item));
      return savedInvoice;
    }

    if (quotationId && !quote) throw new Error('Quotation not found. Refresh the quotation list and try again.');
    if (bookingId && !booking) throw new Error('Booking not found. Refresh the booking list and try again.');
    if (quote && quote.status !== 'Approved') {
      throw new Error('Invoice not created: only an approved quotation can be converted into an invoice.');
    }
    if (quote && invoices.some((invoice) => invoice.quotationId === quote.id)) {
      throw new Error('Invoice not created: this quotation already has an invoice. Open the existing invoice instead of creating a duplicate.');
    }
    if (booking && !quote) {
      throw new Error('Invoice not created: a booking budget is indicative, not an approved price. Create and approve an itemized quotation first.');
    }

    const baseCustomerName = customData?.customerName?.trim() || quote?.customerName?.trim() || booking?.customerName?.trim() || '';
    const baseCustomerPhone = customData?.customerPhone?.trim() || quote?.customerPhone?.trim() || booking?.customerPhone?.trim() || '';
    const baseCustomerEmail = customData?.customerEmail?.trim() || quote?.customerEmail?.trim() || booking?.customerEmail?.trim() || '';
    const baseCustomerAddress = customData?.customerAddress?.trim() || quote?.customerAddress?.trim() || booking?.customerAddress?.trim() || '';

    if (!baseCustomerName || !baseCustomerAddress) {
      throw new Error('Invoice not created: enter the customer name and billing address first.');
    }

    const nextNum = 100 + invoices.length + 1;
    const invNumber = `KK-INV-2026-${String(nextNum).padStart(3, '0')}`;
    const today = new Date().toISOString().split('T')[0];
    const due = new Date(Date.now() + 15 * 86400000).toISOString().split('T')[0];
    const placeOfSupply = customData?.placeOfSupply?.trim() || '';
    if (!/^\d{2}-.+/.test(placeOfSupply)) {
      throw new Error('Invoice not created: select the actual place of supply before GST is calculated. No state will be assumed.');
    }
    const stateCode = placeOfSupply.slice(0, 2);

    let taxable = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;
    let grandTotal = 0;

    let items = customData?.items || [];

    if (items.length === 0 && quote) {
      items = quote.items.map((qi, idx) => {
        const gstBreak = calculateGSTBreakdown(qi.amount, stateCode, quote.gstRate || 18);
        return {
          id: `item-${idx}-${Date.now()}`,
          description: qi.description,
          hsnSac: qi.hsnSac || '7308',
          quantity: qi.quantity,
          unit: qi.unit,
          unitPrice: qi.unitPrice,
          taxableValue: qi.amount,
          gstRate: quote.gstRate || 18,
          cgstRate: gstBreak.cgstRate,
          cgstAmount: gstBreak.cgstAmount,
          sgstRate: gstBreak.sgstRate,
          sgstAmount: gstBreak.sgstAmount,
          igstRate: gstBreak.igstRate,
          igstAmount: gstBreak.igstAmount,
          total: gstBreak.grandTotal,
        };
      });
    } else if (items.length === 0 && booking) {
      // A booking budget is an indicative customer budget, not an approved sale value.
      // Never convert it into an invoice amount or invent a billable scope.
      throw new Error('Invoice not created: a booking budget is not an approved price. Create and approve an itemized quotation first.');
    }

    if (items.length === 0) {
      throw new Error('Invoice not created: add at least one priced line item or create it from a quotation.');
    }
    const invalidItem = items.some((item) => {
      const taxableValue = Number(item.taxableValue);
      const cgstAmount = Number(item.cgstAmount);
      const sgstAmount = Number(item.sgstAmount);
      const igstAmount = Number(item.igstAmount);
      const total = Number(item.total);
      const gstAmounts = [cgstAmount, sgstAmount, igstAmount];
      const calculatedTotal = taxableValue + cgstAmount + sgstAmount + igstAmount;
      return !item.description?.trim() ||
        !Number.isFinite(Number(item.quantity)) || Number(item.quantity) <= 0 ||
        !Number.isFinite(taxableValue) || taxableValue <= 0 ||
        !Number.isFinite(Number(item.unitPrice)) || Number(item.unitPrice) < 0 ||
        !Number.isFinite(Number(item.gstRate)) || Number(item.gstRate) < 0 ||
        gstAmounts.some((amount) => !Number.isFinite(amount) || amount < 0) ||
        !Number.isFinite(total) || total <= 0 ||
        Math.abs(total - calculatedTotal) > 0.02;
    });
    if (invalidItem) {
      throw new Error('Invoice not created: every line item must have a description, valid quantity and calculated amount.');
    }

    items.forEach((item) => {
      taxable += item.taxableValue;
      totalCgst += item.cgstAmount;
      totalSgst += item.sgstAmount;
      totalIgst += item.igstAmount;
      grandTotal += item.total;
    });

    const newInvoice: GSTInvoice = {
      id: `inv-${Date.now()}`,
      invoiceNumber: invNumber,
      invoiceDate: today,
      dueDate: due,
      bookingId,
      quotationId,
      placeOfSupply,
      stateCode,
      reverseCharge: 'No',
      customerName: baseCustomerName,
      customerPhone: baseCustomerPhone,
      customerEmail: baseCustomerEmail,
      customerAddress: baseCustomerAddress,
      customerGstin: customData?.customerGstin || '',
      customerPan: customData?.customerPan || '',
      items,
      taxableAmount: taxable,
      totalCgst,
      totalSgst,
      totalIgst,
      grandTotal,
      amountInWords: numberToIndianWords(grandTotal),
      paymentStatus: customData?.paymentStatus || 'Unpaid',
      paymentMode: customData?.paymentMode,
      paymentDate: customData?.paymentDate,
      notes: customData?.notes || 'Thank you for your business. Subject to Noida jurisdiction.',
    };

    setInvoices((prev) => [newInvoice, ...prev]);

    if (bookingId) {
      setBookings((prev) =>
        prev.map((b) => (b.id === bookingId ? { ...b, invoiceId: newInvoice.id } : b))
      );
    }

    return newInvoice;
  };

  const updateInvoicePayment = async (
    invoiceId: string,
    status: GSTInvoice['paymentStatus'],
    mode?: GSTInvoice['paymentMode'],
    notes?: string
  ): Promise<void> => {
    const invoice = invoices.find((item) => item.id === invoiceId);
    if (!invoice) throw new Error('Invoice not found. Refresh the invoice list and try again.');
    if (!canManuallySetInvoiceStatus(invoice.paymentStatus, invoice.paidAmount, status)) {
      throw new Error('Invoices with recorded payments cannot be reset to unpaid or cancelled. Payment status is calculated from recorded successful payments.');
    }
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(invoiceId)) {
      if (currentUser?.role !== 'admin') throw new Error('Only admins can update invoice payment status.');
      const response = await fetch(`/api/workflows/invoices/${encodeURIComponent(invoiceId)}/payment-status`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || payload?.paymentStatus !== status) {
        throw new Error(payload?.error || 'Unable to update invoice payment status.');
      }
    }
    setInvoices((prev) =>
      prev.map((inv) => {
        if (inv.id !== invoiceId) return inv;
        return {
          ...inv,
          paymentStatus: status,
          paymentMode: mode || inv.paymentMode,
          notes: notes !== undefined ? notes : inv.notes,
        };
      })
    );
    setSelectedInvoice((previous) => previous?.id === invoiceId
      ? { ...previous, paymentStatus: status, paymentMode: mode || previous.paymentMode,
        notes: notes !== undefined ? notes : previous.notes }
      : previous);
  };

  // Telegram Leads
  const addTelegramLead = async (data: {
    name: string;
    phone: string;
    serviceRequired: string;
    location: string;
    budget: string;
    initialMessage?: string;
  }): Promise<TelegramLead> => {
    const response = await fetch('/api/properties/contact-leads', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lead: {
          name: data.name,
          phone: data.phone,
          serviceRequired: data.serviceRequired,
          location: data.location,
          budget: data.budget,
          message: data.initialMessage || `Interested in ${data.serviceRequired} at ${data.location}.`,
        },
      }),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.success || !payload?.leadId) {
      throw new Error(payload?.error || 'Unable to submit your enquiry. Please try again.');
    }

    const newLead: TelegramLead = {
      id: String(payload.leadId),
      source: 'contact_form',
      telegramChatId: '',
      username: '',
      name: data.name,
      phone: data.phone,
      serviceRequired: data.serviceRequired,
      location: data.location,
      budget: data.budget,
      status: 'New',
      createdAt: payload.createdAt || new Date().toISOString(),
      chatHistory: [{
        sender: 'user',
        message: data.initialMessage || `Interested in ${data.serviceRequired} at ${data.location}.`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      }],
    };
    // A deduplicated response points to the original server record. Do not replace its
    // canonical details with the latest retry payload in the local lead snapshot.
    if (payload.duplicate !== true) {
      setLeads((previous) => [newLead, ...previous.filter((lead) => lead.id !== newLead.id)]);
    }
    return newLead;
  };

  const addPropertyLeadNote = async (leadId: string, message: string): Promise<{ timestamp: string; status: TelegramLead['status'] }> => {
    const requestAdminId = activeAdminUserIdRef.current;
    if (!requestAdminId) throw new Error('Admin session is no longer active.');
    const response = await fetch(`/api/properties/enquiries/admin/${encodeURIComponent(leadId)}/notes`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.success) {
      throw new Error(payload?.error || 'Unable to save internal note.');
    }
    const timestamp = String(payload.timestamp || new Date().toISOString());
    const status: TelegramLead['status'] = payload.status === 'Contacted' || payload.status === 'Qualified' || payload.status === 'Converted' || payload.status === 'Closed'
      ? payload.status : 'New';
    if (activeAdminUserIdRef.current === requestAdminId) {
      setLeads((previous) => previous.map((lead) => lead.id === leadId ? {
        ...lead,
        status,
        chatHistory: [...lead.chatHistory, {
          sender: 'admin',
          message,
          timestamp,
        }],
      } : lead));
    }
    return { timestamp, status };
  };

  const replyToTelegramLead = (leadId: string, message: string, sender: 'admin' | 'bot' = 'admin') => {
    setLeads((prev) =>
      prev.map((lead) => {
        if (lead.id !== leadId) return lead;
        return {
          ...lead,
          status: lead.status === 'New' ? 'Contacted' : lead.status,
          chatHistory: [
            ...lead.chatHistory,
            {
              sender,
              message,
              timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            },
          ],
        };
      })
    );
  };

  const updateLeadStatus = async (leadId: string, status: TelegramLead['status']): Promise<void> => {
    const requestAdminId = activeAdminUserIdRef.current;
    if (!requestAdminId) throw new Error('Admin session is no longer active.');
    const lead = leads.find((item) => item.id === leadId);
    if (lead && !lead.telegramChatId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(leadId)) {
      const response = await fetch(`/api/properties/enquiries/admin/${encodeURIComponent(leadId)}/status`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || 'Unable to update website enquiry status.');
    }
    if (activeAdminUserIdRef.current === requestAdminId) {
      setLeads((previous) => previous.map((item) => item.id === leadId ? { ...item, status } : item));
    }
  };

  const assignLeadToProvider = async (leadId: string, providerId: string | null): Promise<void> => {
    const requestAdminId = activeAdminUserIdRef.current;
    if (!requestAdminId) throw new Error('Admin session is no longer active.');
    const lead = leads.find((item) => item.id === leadId);
    if (!lead) throw new Error('Lead not found.');
    const isDatabaseLead = !lead.telegramChatId
      && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(leadId);
    if (isDatabaseLead) {
      const response = await fetch(`/api/properties/enquiries/admin/${encodeURIComponent(leadId)}/assignee`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assignedTo: providerId }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || payload?.success !== true) {
        throw new Error(payload?.error || 'Unable to assign this lead.');
      }
    }
    if (activeAdminUserIdRef.current === requestAdminId) {
      const provider = users.find((item) => item.id === providerId && item.role === 'provider');
      setLeads((previous) => previous.map((item) => item.id === leadId
        ? { ...item, assignedTo: providerId || undefined, assignedToName: provider?.name || undefined }
        : item));
    }
  };

  const convertLeadToBooking = async (leadId: string): Promise<Booking> => {
    const lead = leads.find((l) => l.id === leadId);
    if (!lead) throw new Error('Lead not found');
    if (convertedLeadIdsRef.current.has(leadId)) {
      throw new Error('This lead is already being converted or has been converted. Open the linked booking instead.');
    }
    assertLeadCanConvert(lead);

    const parsedBudget = parseLeadBudgetAmount(lead.budget) ?? Number.NaN;
    const serviceRequirement = lead.serviceRequired.trim().toLowerCase();
    if (!serviceRequirement) {
      throw new Error('Add the required service to this lead before converting it.');
    }

    const matchedService = findLeadConversionService(services, serviceRequirement);
    if (!matchedService) {
      throw new Error('No matching service is configured for this lead. Map the lead to a service before converting it.');
    }

    const releaseConversionLock = acquireLeadConversionLock(convertedLeadIdsRef.current, leadId);
    if (!releaseConversionLock) {
      throw new Error('This lead is already being converted or has been converted. Open the linked booking instead.');
    }

    try {
      // Website leads have UUIDs and are converted transactionally on the server.
      // Telegram/local preview leads retain their clearly labelled preview workflow.
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(leadId)) {
        const requestAdminId = activeAdminUserIdRef.current;
        if (!requestAdminId) throw new Error('Admin session is no longer active.');
        const response = await fetch(`/api/workflows/leads/${encodeURIComponent(leadId)}/convert`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            serviceName: matchedService.name,
            serviceCategory: matchedService.category,
          }),
        });
        const payload = await response.json().catch(() => null);
        if (!response.ok || !payload?.booking) {
          throw new Error(payload?.error || 'Unable to create the database booking.');
        }
        const row = payload.booking;
        const newBooking: Booking = {
          id: String(row.id),
          bookingNumber: String(row.booking_number),
          bookingType: 'Service Booking',
          customerName: String(row.customer_name || lead.name),
          customerPhone: String(row.customer_phone || lead.phone),
          customerEmail: String(row.customer_email || ''),
          customerAddress: String(row.location || lead.location),
          serviceId: String(row.metadata?.serviceId || matchedService.id),
          serviceName: String(row.service_name || matchedService.name),
          serviceCategory: matchedService.category,
          serviceArea: String(row.location || lead.location).toLowerCase().includes('noida') ? 'Noida' : '',
          preferredDate: '',
          preferredTimeSlot: '',
          description: String(row.description || ''),
          ...(Number.isSafeInteger(parsedBudget) && parsedBudget > 0 ? { budgetEstimate: parsedBudget } : {}),
          urgency: 'Standard',
          status: 'Requested',
          createdAt: new Date(row.created_at || Date.now()).toISOString(),
          paymentStatus: 'Pending',
          paidAmount: 0,
          termsAccepted: false,
        };
        if (activeAdminUserIdRef.current === requestAdminId) {
          setBookings((previous) => [newBooking, ...previous.filter((booking) => booking.id !== newBooking.id)]);
          setLeads((previous) => previous.map((item) =>
            item.id === leadId ? { ...item, status: 'Converted', linkedBookingId: newBooking.id } : item
          ));
        }
        return newBooking;
      }

      // Non-database Telegram leads remain preview-only and are never sent to the workflow API.
      const newBooking = addBooking({
        customerName: lead.name,
        customerPhone: lead.phone,
        customerEmail: '',
        customerAddress: lead.location,
        serviceId: matchedService.id,
        serviceName: matchedService.name,
        serviceCategory: matchedService.category,
        serviceArea: lead.location.toLowerCase().includes('noida') ? 'Noida' : '',
        preferredDate: '',
        preferredTimeSlot: '',
        description: `Preview from Lead (${lead.id}). Service: ${lead.serviceRequired}. Budget supplied: ${lead.budget}`,
        ...(Number.isSafeInteger(parsedBudget) && parsedBudget > 0 ? { budgetEstimate: parsedBudget } : {}),
        urgency: 'Standard',
      });
      setLeads((prev) => prev.map((item) =>
        item.id === leadId ? { ...item, status: 'Converted', linkedBookingId: newBooking.id } : item
      ));
      return newBooking;
    } catch (error) {
      releaseConversionLock();
      throw error;
    }
  };

  // AI Chat Sessions
  const updateSettings = (newSettings: Partial<AppSettings>) => {
    // Company and financial settings are editable only inside an authenticated admin session.
    if (currentUser?.role !== 'admin') return;

    setSettings((prev) => ({
      ...prev,
      ...newSettings,
      bankAccount: {
        ...prev.bankAccount,
        ...(newSettings.bankAccount || {}),
      },
      whatsapp: {
        ...prev.whatsapp,
        ...(newSettings.whatsapp || {}),
      },
      telegram: {
        ...prev.telegram,
        ...(newSettings.telegram || {}),
        botToken: '',
      },
      aiChatbot: {
        ...prev.aiChatbot,
        ...(newSettings.aiChatbot || {}),
      },
    }));
    if (currentUser?.role === 'admin') setAdminSettingsRevision((revision) => revision + 1);
  };

  const saveAiChatSession = (session: AIChatSession) => {
    setAiSessions((prev) => {
      const existingIdx = prev.findIndex((s) => s.id === session.id);
      if (existingIdx >= 0) {
        const updated = [...prev];
        updated[existingIdx] = session;
        return updated;
      }
      return [session, ...prev];
    });

    if (session.leadCaptured) {
      // Only persist a CRM lead when the customer actually supplied all required details.
      // Never fill missing fields with guessed defaults such as "Noida NCR" or "Engineering Service".
      const lead = normalizeCapturedLead(session.leadCaptured);
      if (!lead) return;
      const leadPhone = lead.phone;
      const normalizedLeadPhone = leadPhone.replace(/^\+91/, '');
      // Suppress duplicate state updates within this chat session, not every future enquiry from the same phone.
      // The API applies the authoritative 24-hour phone-based duplicate window across sessions.
      const submissionKey = `${session.id}:${normalizedLeadPhone}`;
      if (aiLeadSubmissionRef.current.has(submissionKey)) return;
      aiLeadSubmissionRef.current.add(submissionKey);
      const initialMessage = session.messages.filter((message) => message.role === 'user').slice(-1)[0]?.text
        || 'Lead captured through KlickKar AI Assistant (' + session.messages.length + ' messages exchanged).';
      void fetch('/api/properties/ai-leads', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lead: {
            ...lead,
            message: initialMessage,
            chatHistory: session.messages.slice(-20).map((entry) => ({
              sender: entry.role === 'user' ? 'user' : 'bot',
              message: entry.text,
            })),
          },
        }),
      }).then(async (response) => {
        const payload = await response.json().catch(() => null);
        if (!response.ok || !payload?.leadId) {
          throw new Error(payload?.error || 'Unable to persist AI chat lead.');
        }
        const leadId = String(payload.leadId);
        setLeads((previous) => {
          if (previous.some((item) => item.id === leadId)) {
            return previous;
          }
          const now = new Date().toISOString();
          const localChatHistory = session.messages.slice(-20)
            .filter((entry) => entry.text.trim())
            .map((entry) => ({
              sender: entry.role === 'user' ? 'user' as const : 'bot' as const,
              message: entry.text,
              timestamp: entry.timestamp || now,
            }));
          const newLead: TelegramLead = {
            id: leadId,
            telegramChatId: '',
            username: '',
            name: lead.name,
            phone: leadPhone,
            serviceRequired: lead.serviceRequired,
            location: lead.location,
            budget: lead.budget,
            status: 'New',
            createdAt: now,
            chatHistory: localChatHistory.length > 0
              ? localChatHistory
              : [{ sender: 'user' as const, message: initialMessage, timestamp: now }],
          };
          return [newLead, ...previous];
        });
      }).catch((error) => {
        aiLeadSubmissionRef.current.delete(submissionKey);
        console.error('AI chat lead persistence failed:', error instanceof Error ? error.message : 'Unknown error');
      });
    }
  };

  const updateAiSessionStatus = (id: string, status: AIChatSession['status']) => {
    setAiSessions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, status } : s))
    );
  };

  const resetAllData = async (): Promise<void> => {
    // Revoke the server-side session before clearing the admin UI state.
    await logout();
    setUsers([]);
    setCurrentUser(null);
    setRole('customer');
    servicesRef.current = import.meta.env.DEV ? INITIAL_SERVICES : [];
    setServices(servicesRef.current);
    offersRef.current = import.meta.env.DEV ? INITIAL_OFFERS : [];
    setOffers(offersRef.current);
    setSiteContent(INITIAL_SITE_CONTENT);
    setProviders(import.meta.env.DEV ? INITIAL_PROVIDERS : []);
    setBookings(import.meta.env.DEV ? INITIAL_BOOKINGS : []);
    setQuotations(import.meta.env.DEV ? INITIAL_QUOTATIONS : []);
    setInvoices(import.meta.env.DEV ? INITIAL_INVOICES : []);
    setLeads(import.meta.env.DEV ? sanitizeLocalPreviewLeads(INITIAL_TELEGRAM_LEADS) : []);
    setAiSessions(import.meta.env.DEV ? INITIAL_AI_SESSIONS : []);
    setSettings(OFFICIAL_COMPANY_DETAILS);
    removeBrowserStorageItems(() => window.localStorage, Object.values(STORAGE_KEYS));
  };

  return (
    <AppContext.Provider
      value={{
        role,
        setRole,
        activeNav,
        setActiveNav,
        currentUser,
        users,
        login,
        logout,
        updateOwnProfile,
        registerCustomer,
        addUser,
        updateUserStatus,
        updateUserPartnerType,
        resetUserPassword,
        deleteUser,
        isAuthModalOpen,
        setIsAuthModalOpen,
        authModalTargetRole,
        openAuthModal,
        cmsLoaded,
        cmsSaveStatus,
        cmsSaveError,
        retryCmsSave,
        properties,
        propertyLoadStatus,
        retryPropertyLoad,
        addProperty,
        updateProperty,
        deleteProperty,
        services,
        addService,
        importServiceDrafts,
        updateService,
        deleteService,
        siteContent,
        updateSiteContent,
        offers,
        addOffer,
        updateOffer,
        deleteOffer,
        toggleOffer,
        providers,
        bookings,
        quotations,
        invoices,
        leads,
        payments,
        settings,
        settingsPersistenceStatus,
        selectedInvoice,
        setSelectedInvoice,
        selectedQuotation,
        setSelectedQuotation,
        isBookingModalOpen,
        setIsBookingModalOpen,
        closeBookingModal,
        preselectedServiceId,
        openBookingForService,
        isTelegramModalOpen,
        setIsTelegramModalOpen,
        activePaymentModal,
        openPaymentModal,
        closePaymentModal,
        activeReceipt,
        setActiveReceipt,
        recordPayment,
        updatePaymentStatus,
        updatePaymentTerms,
        isLegalModalOpen,
        setIsLegalModalOpen,
        legalModalTab,
        setLegalModalTab,
        openLegalModal,
        addBooking,
        updateBookingStatus,
        proposeBookingSiteVisit,
        uploadBookingSiteVisitPhoto,
        reviewBookingSiteVisitProposal,
        assignProviderToBooking,
        addQuotation,
        approveQuotation,
        rejectQuotation,
        createInvoiceFromBookingOrQuote,
        updateInvoicePayment,
        addTelegramLead,
        replyToTelegramLead,
        propertyLeadsHasMore,
        propertyLeadsLoading,
        loadMorePropertyLeads,
        addPropertyLeadNote,
        updateLeadStatus,
        assignLeadToProvider,
        convertLeadToBooking,
        aiSessions,
        saveAiChatSession,
        updateAiSessionStatus,
        updateSettings,
        resetAllData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
