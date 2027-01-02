import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { PropertyAdminPanel } from './PropertyAdminPanel';
import { INFO_PAGE_EDITOR_DEFAULTS } from '../public/InfoPages';
import { HOME_SERVICE_DRAFTS } from '../../data/draftServiceCatalog';
import { INITIAL_PROPERTY_CATEGORY_CONTENT } from '../../data/propertyCategoryContent';
import { SITE_PAGE_EDITOR_DEFAULTS, SITE_PAGE_EDITOR_OPTIONS } from '../../data/sitePageDefaults';

import {
  Booking,
  BookingStatus,
  GSTInvoice,
  Quotation,
  TelegramLead,
  InvoiceItem,
  AIChatSession,
  ServiceItem,
  OfferItem,
  UserAccount,
  UserRole,
  SiteTestimonial,
  SiteClient,
  SiteGalleryItem,
  SiteGalleryCategory,
  SitePropertyCategoryContent,
  ManagedSitePageContent,
  ManagedSitePageKey,
  SiteContent,
  InfoPageEditorContent,
  InfoPageKey,
} from '../../types';
import { formatINR, formatDateIN, calculateGSTBreakdown } from '../../utils/gstHelper';
import { isValidGstPlaceOfSupply } from '../../utils/gstStateCodes';
import { isValidDateOnly } from '../../utils/dateOnly';
import { MAX_OFFER_CATALOG_ITEMS } from '../../utils/offerCatalogLimit';
import { getServiceDraftImportCount } from '../../utils/serviceCatalogLimit';
import { maskBankAccountNumber } from '../../utils/bankAccountDisplay';
import { calculateInvoiceRevenueTotals } from '../../utils/invoiceRevenue';
import { getCredentialFreeHttpsImageUrl } from '../../utils/safeImageUrl';
import { OFFICIAL_COMPANY_DETAILS, ASSETS, SERVICE_AREAS, GST_STATE_CODES } from '../../data/companyDetails';
import {
  Building2,
  TrendingUp,
  FileCheck2,
  Users,
  Send,
  MessageCircle,
  Plus,
  Search,
  Filter,
  CheckCircle,
  XCircle,
  Download,
  Printer,
  FileText,
  Clock,
  Sparkles,
  Bot,
  Settings,
  Landmark,
  ShieldAlert,
  ArrowRight,
  Eye,
  Check,
  Edit,
  Trash2,
  Tag,
  Percent,
  Image,
  Globe,
  Lock,
  ShieldCheck,
  KeyRound,
  AlertTriangle,
  UserCheck,
  Layers,
} from 'lucide-react';

const getTodayDateOnly = (): string => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

const getDefaultOfferExpiryDate = (): string => {
  const date = new Date();
  date.setDate(date.getDate() + 30);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

const InfoPageHeroPreview: React.FC<{ imageUrl: string; title: string }> = ({ imageUrl, title }) => {
  const [failedUrl, setFailedUrl] = useState('');
  let safeUrl = '';
  try {
    const parsed = new URL(imageUrl.trim());
    if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) safeUrl = parsed.toString();
  } catch { safeUrl = ''; }

  if (!safeUrl) {
    return <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-500">Enter a valid public HTTPS image URL to preview this page banner.</div>;
  }
  if (failedUrl === safeUrl) {
    return <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">Image preview could not load. Check that the URL points directly to a publicly accessible image.</div>;
  }
  return (
    <figure className="kk-admin-image-preview overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
      <img src={safeUrl} alt={title ? title + ' page banner preview' : 'Page banner preview'} loading="lazy" decoding="async" onError={() => setFailedUrl(safeUrl)} className="h-40 w-full object-cover sm:h-52" />
      <figcaption className="px-3 py-2 text-[11px] text-slate-500">Live image preview · {title || 'Untitled page'}</figcaption>
    </figure>
  );
};

const buildManagedPageDrafts = (siteContent: SiteContent): Record<ManagedSitePageKey, ManagedSitePageContent> => {
  const result = {} as Record<ManagedSitePageKey, ManagedSitePageContent>;
  for (const option of SITE_PAGE_EDITOR_OPTIONS) {
    const key = option.value;
    const base = SITE_PAGE_EDITOR_DEFAULTS[key];
    const stored = siteContent.managedPages?.[key];
    result[key] = {
      ...base,
      ...(key === 'home' ? { eyebrow: siteContent.heroTagline, title: siteContent.heroHeadline, introduction: siteContent.heroSubheadline } : {}),
      ...(key === 'about' ? { title: siteContent.aboutHeadline, introduction: siteContent.aboutDescription } : {}),
      ...(key === 'property' ? { title: siteContent.propertyPageHeadline ?? base.title, introduction: siteContent.propertyPageIntroduction ?? base.introduction } : {}),
      ...stored,
      blocks: (stored?.blocks ?? base.blocks).map((block) => ({ ...block })),
    };
  }
  return result;
};

const SitePageDraftPreview: React.FC<{ draft: ManagedSitePageContent }> = ({ draft }) => {
  const imageUrl = getCredentialFreeHttpsImageUrl(draft.heroImageUrl);
  const blocks = (draft.blocks ?? []).filter((block) => block.active !== false && (block.title.trim() || block.body.trim() || block.imageUrl.trim())).slice(0, 3);
  return (
    <section aria-label="Main website page preview" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 bg-slate-50 p-4">
        <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-blue-700">Live draft preview</p>
        <p className="mt-2 text-xs font-bold uppercase text-slate-500">{draft.eyebrow || 'Page eyebrow'}</p>
        <h3 className="mt-1 text-xl font-black text-slate-900">{draft.title || 'Untitled page'}</h3>
        <p className="mt-2 text-sm leading-6 text-slate-600">{draft.introduction || 'Page introduction will appear here.'}</p>
      </div>
      {imageUrl && <img src={imageUrl} alt={draft.title || 'Page preview'} loading="lazy" decoding="async" className="max-h-48 w-full object-cover" />}
      <div className="space-y-3 p-4">
        {draft.contentText.trim() && <p className="whitespace-pre-wrap text-xs leading-6 text-slate-600">{draft.contentText.split(/\n\s*\n/)[0].slice(0, 360)}</p>}
        {blocks.map((block) => {
          const blockImage = getCredentialFreeHttpsImageUrl(block.imageUrl);
          return <article key={block.id} className="flex gap-3 rounded-lg border border-slate-100 p-3">
            {blockImage && <img src={blockImage} alt={block.imageAlt || block.title || 'Content card preview'} className="h-16 w-20 rounded-md object-cover" />}
            <div><p className="text-xs font-bold text-slate-800">{block.title || 'Untitled content card'}</p><p className="mt-1 line-clamp-3 text-xs text-slate-600">{block.body || 'Card text will appear here.'}</p></div>
          </article>;
        })}
      </div>
    </section>
  );
};

const InfoPageDraftPreview: React.FC<{ page: InfoPageKey; draft: InfoPageEditorContent }> = ({ page, draft }) => {
  const sourceBlocks = page === 'faq' && draft.faqItems
    ? draft.faqItems.map((item) => '## ' + item.question + '\n' + item.answer)
    : page === 'blog' && draft.blogPosts
      ? draft.blogPosts.map((post) => '## ' + post.title + '\n' + post.summary + '\n\n' + post.content)
      : page === 'subscription-plans' && draft.subscriptionPlans
        ? draft.subscriptionPlans.map((plan) => '## ' + plan.name + (plan.active === false ? ' (Draft)' : '') + '\nAudience: ' + plan.audience + '\n' + plan.description + '\n' + plan.examples.map((item) => '- ' + item).join('\n'))
        : draft.contentText.split(/\n\s*\n/);
  const sections = sourceBlocks.map((part) => part.trim()).filter(Boolean).slice(0, 8);
  return (
    <section aria-label="Page content preview" className="kk-admin-page-preview overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 bg-slate-50 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-blue-700">Live draft preview</p>
          <span className="rounded-full bg-blue-50 px-2 py-1 text-[10px] font-bold text-blue-700">{page.replace(/-/g, ' ')}</span>
        </div>
        <h3 className="mt-2 text-xl font-black text-slate-900">{draft.title || 'Untitled page'}</h3>
        <p className="mt-1 text-sm leading-6 text-slate-600">{draft.introduction || 'Page introduction will appear here.'}</p>
      </div>
      <div className="space-y-3 p-4">
        {sections.length === 0 ? <p className="text-xs text-slate-400">Your page content preview will appear here as you type.</p> : sections.map((section, index) => {
          const lines = section.split('\n');
          const heading = lines[0].startsWith('## ') ? lines.shift()?.replace(/^##\s*/, '') : '';
          const body = lines.join('\n').trim();
          return (
            <article key={index} className="rounded-xl border border-slate-100 p-3">
              {heading && <h4 className="mb-2 text-sm font-bold text-slate-900">{heading}</h4>}
              {body.split('\n').filter(Boolean).map((line, lineIndex) => (
                <p key={lineIndex} className="mb-1 whitespace-pre-wrap text-xs leading-6 text-slate-600">{line.replace(/^- /, '• ')}</p>
              ))}
            </article>
          );
        })}
        {draft.contentText.length > 0 && <p className="text-[10px] text-slate-400">Preview limited to first 8 content blocks.</p>}
      </div>
    </section>
  );
};

export const AdminDashboard: React.FC = () => {
  const {
    currentUser,
    cmsLoaded,
    cmsSaveStatus,
    cmsSaveError,
    retryCmsSave,
    openAuthModal,
    bookings,
    quotations,
    invoices,
    leads,
    propertyLeadsHasMore,
    propertyLeadsLoading,
    loadMorePropertyLeads,
    aiSessions,
    providers,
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
    users,
    addUser,
    updateUserStatus,
    updateUserPartnerType,
    resetUserPassword,
    deleteUser,
    settings,
    settingsPersistenceStatus,
    updateBookingStatus,
    reviewBookingSiteVisitProposal,
    assignProviderToBooking,
    createInvoiceFromBookingOrQuote,
    updateInvoicePayment,
    setSelectedInvoice,
    setSelectedQuotation,
    replyToTelegramLead,
    addPropertyLeadNote,
    updateLeadStatus,
    assignLeadToProvider,
    convertLeadToBooking,
    updateSettings,
    resetAllData,
  } = useApp();

  const [activeTab, setActiveTab] = useState<
    'overview' | 'services' | 'property' | 'gallery' | 'content_offers' | 'info_pages' | 'bookings' | 'invoices' | 'quotations' | 'leads' | 'users_rbac' | 'settings'
  >('property');

  const [bookingFilter, setBookingFilter] = useState<string>('All');
  const [savingSiteVisitReviewId, setSavingSiteVisitReviewId] = useState<string | null>(null);
  const [siteVisitReviewError, setSiteVisitReviewError] = useState('');
  const [invoiceFilter, setInvoiceFilter] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [leadStatusFilter, setLeadStatusFilter] = useState('All');
  const [leadSourceFilter, setLeadSourceFilter] = useState('All');
  const [isExportingLeads, setIsExportingLeads] = useState(false);
  const [convertingLeadId, setConvertingLeadId] = useState<string | null>(null);
  const [leadConversionMessage, setLeadConversionMessage] = useState('');
  const [databaseTargetStatus, setDatabaseTargetStatus] = useState<'idle' | 'checking' | 'verified' | 'unverified' | 'unavailable'>('idle');
  const [databaseTargetConfigured, setDatabaseTargetConfigured] = useState<boolean | null>(null);
  const [showBankAccountNumber, setShowBankAccountNumber] = useState(false);

  useEffect(() => {
    const concealBankAccountNumber = () => setShowBankAccountNumber(false);
    const concealWhenHidden = () => {
      if (document.visibilityState !== 'visible') concealBankAccountNumber();
    };

    concealBankAccountNumber();
    window.addEventListener('blur', concealBankAccountNumber);
    document.addEventListener('visibilitychange', concealWhenHidden);
    return () => {
      window.removeEventListener('blur', concealBankAccountNumber);
      document.removeEventListener('visibilitychange', concealWhenHidden);
    };
  }, [currentUser?.id, currentUser?.role, activeTab]);

  const checkDatabaseTarget = async () => {
    setDatabaseTargetStatus('checking');
    setDatabaseTargetConfigured(null);
    try {
      const response = await fetch('/api/admin/system/database-target', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      const payload = await response.json() as {
        status?: 'verified' | 'unverified' | 'unavailable';
        expectedBranchConfigured?: boolean;
      };
      if (payload.status === 'verified' && response.ok) {
        setDatabaseTargetStatus('verified');
        setDatabaseTargetConfigured(payload.expectedBranchConfigured === true);
      } else if (payload.status === 'unverified') {
        setDatabaseTargetStatus('unverified');
        setDatabaseTargetConfigured(payload.expectedBranchConfigured === true);
      } else {
        setDatabaseTargetStatus('unavailable');
      }
    } catch {
      setDatabaseTargetStatus('unavailable');
    }
  };

  const handleLeadConversion = async (leadId: string) => {
    setConvertingLeadId(leadId);
    setLeadConversionMessage('');
    try {
      const booking = await convertLeadToBooking(leadId);
      setLeadConversionMessage(`Booking ${booking.bookingNumber} created successfully.`);
    } catch (error) {
      setLeadConversionMessage(error instanceof Error ? error.message : 'Unable to convert this lead.');
    } finally {
      setConvertingLeadId(null);
    }
  };

  // Service Management Modal States
  const [showServiceModal, setShowServiceModal] = useState(false);
  const [editingService, setEditingService] = useState<ServiceItem | null>(null);
  const [serviceName, setServiceName] = useState('');
  const [serviceCategory, setServiceCategory] = useState('Prefabrication');
  const [serviceHsn, setServiceHsn] = useState('');
  const [servicePrice, setServicePrice] = useState(0);
  const [serviceUnit, setServiceUnit] = useState('per project');
  const [serviceImg, setServiceImg] = useState('');
  const [serviceDesc, setServiceDesc] = useState('');
  const [serviceFeatures, setServiceFeatures] = useState('');
  const [servicePopular, setServicePopular] = useState(false);
  const [servicePriceOnRequest, setServicePriceOnRequest] = useState(true);
  const [serviceEstimatedDuration, setServiceEstimatedDuration] = useState('');
  const [serviceBenefits, setServiceBenefits] = useState('');
  const [serviceIncluded, setServiceIncluded] = useState('');
  const [serviceExcluded, setServiceExcluded] = useState('');
  const [serviceProcess, setServiceProcess] = useState('');
  const [serviceFaqs, setServiceFaqs] = useState('');
  const [serviceIndicativeMin, setServiceIndicativeMin] = useState('');
  const [serviceIndicativeMax, setServiceIndicativeMax] = useState('');
  const [servicePricingNote, setServicePricingNote] = useState('');
  const [serviceImportMessage, setServiceImportMessage] = useState('');
  const [serviceValidationError, setServiceValidationError] = useState('');

  // Offers Management States
  const [showOfferModal, setShowOfferModal] = useState(false);
  const [offerCode, setOfferCode] = useState('');
  const [offerTitle, setOfferTitle] = useState('');
  const [offerPercent, setOfferPercent] = useState(10);
  const [offerMax, setOfferMax] = useState(25000);
  const [offerDesc, setOfferDesc] = useState('');
  const [offerValidTill, setOfferValidTill] = useState(getDefaultOfferExpiryDate);
  const [offerValidationError, setOfferValidationError] = useState('');

  // Website Content CMS Form States
  const [contentForm, setContentForm] = useState(siteContent);
  const [testimonialsDraft, setTestimonialsDraft] = useState<SiteTestimonial[]>(siteContent.testimonials ?? []);
  const [clientsDraft, setClientsDraft] = useState<SiteClient[]>(siteContent.clients ?? []);
  const [propertyCategoryDraft, setPropertyCategoryDraft] = useState<SitePropertyCategoryContent[]>(() => (siteContent.propertyCategories ?? INITIAL_PROPERTY_CATEGORY_CONTENT).map((item) => ({ ...item })));
  const [galleryDraft, setGalleryDraft] = useState<SiteGalleryItem[]>(siteContent.galleryItems ?? []);
  const [galleryPreviewStatuses, setGalleryPreviewStatuses] = useState<Record<string, { url: string; status: 'loaded' | 'error' }>>({});
  const [galleryValidationError, setGalleryValidationError] = useState('');
  const [contentValidationError, setContentValidationError] = useState('');
  const [contentSavedMsg, setContentSavedMsg] = useState(false);
  const [selectedInfoPage, setSelectedInfoPage] = useState<InfoPageKey>('faq');
  const [infoPageDrafts, setInfoPageDrafts] = useState<Record<InfoPageKey, InfoPageEditorContent>>(() => Object.fromEntries(Object.entries(INFO_PAGE_EDITOR_DEFAULTS).map(([key, value]) => [key, { ...value, ...(siteContent.infoPages?.[key as InfoPageKey] ?? {}) }])) as Record<InfoPageKey, InfoPageEditorContent>);
  const [infoPageSaved, setInfoPageSaved] = useState(false);
  const [selectedManagedPage, setSelectedManagedPage] = useState<ManagedSitePageKey>('home');
  const [managedPageDrafts, setManagedPageDrafts] = useState<Record<ManagedSitePageKey, ManagedSitePageContent>>(() => buildManagedPageDrafts(siteContent));
  const [managedPageSaved, setManagedPageSaved] = useState(false);
  const [managedPageValidationError, setManagedPageValidationError] = useState('');

  useEffect(() => {
    setContentForm(siteContent);
  }, [siteContent]);

  // Keep each editor draft isolated: saving one CMS section must not discard
  // unsaved edits in another section merely because the bundle object changed.
  useEffect(() => {
    setTestimonialsDraft(siteContent.testimonials ?? []);
  }, [siteContent.testimonials]);

  useEffect(() => {
    setClientsDraft(siteContent.clients ?? []);
  }, [siteContent.clients]);

  useEffect(() => {
    setPropertyCategoryDraft((siteContent.propertyCategories ?? INITIAL_PROPERTY_CATEGORY_CONTENT).map((item) => ({ ...item })));
  }, [siteContent.propertyCategories]);

  useEffect(() => {
    setGalleryDraft(siteContent.galleryItems ?? []);
    // A refreshed gallery payload may reuse IDs with changed image URLs.
    // Clear prior preview results so Save cannot trust a stale successful load.
    setGalleryPreviewStatuses({});
  }, [siteContent.galleryItems]);

  useEffect(() => {
    setInfoPageDrafts(Object.fromEntries(Object.entries(INFO_PAGE_EDITOR_DEFAULTS).map(([key, value]) => [key, { ...value, ...(siteContent.infoPages?.[key as InfoPageKey] ?? {}) }])) as Record<InfoPageKey, InfoPageEditorContent>);
  }, [siteContent.infoPages]);

  useEffect(() => {
    setManagedPageDrafts(buildManagedPageDrafts(siteContent));
  }, [
    siteContent.managedPages,
    siteContent.heroTagline,
    siteContent.heroHeadline,
    siteContent.heroSubheadline,
    siteContent.aboutHeadline,
    siteContent.aboutDescription,
    siteContent.propertyPageHeadline,
    siteContent.propertyPageIntroduction,
  ]);

  // User RBAC Management States
  const [showUserModal, setShowUserModal] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPass, setNewUserPass] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('provider');
  const [newUserPartnerType, setNewUserPartnerType] = useState<NonNullable<UserAccount['partnerType']>>('vendor');
  const [pendingPartnerTypes, setPendingPartnerTypes] = useState<Record<string, NonNullable<UserAccount['partnerType']>>>({});
  const [savingPartnerTypeId, setSavingPartnerTypeId] = useState<string | null>(null);
  const [newUserPhone, setNewUserPhone] = useState('+91 ');
  const [newUserCompany, setNewUserCompany] = useState('');
  const [resetPassModalUser, setResetPassModalUser] = useState<UserAccount | null>(null);
  const [newPassVal, setNewPassVal] = useState('');
  const [userActionError, setUserActionError] = useState('');
  const [userActionLoading, setUserActionLoading] = useState(false);

  // Invoice Generator Modal
  const [showCreateInvoiceModal, setShowCreateInvoiceModal] = useState(false);
  const [pendingInvoiceQuotationId, setPendingInvoiceQuotationId] = useState<string | null>(null);
  const [newInvCustomer, setNewInvCustomer] = useState('');
  const [newInvPhone, setNewInvPhone] = useState('');
  const [newInvAddress, setNewInvAddress] = useState('');
  const [newInvGstin, setNewInvGstin] = useState('');
  const [newInvPlaceOfSupply, setNewInvPlaceOfSupply] = useState('');
  const [newInvDesc, setNewInvDesc] = useState('');
  const [newInvHsn, setNewInvHsn] = useState('');
  const [newInvAmount, setNewInvAmount] = useState<number>(0);
  const [newInvGstRate, setNewInvGstRate] = useState<number | ''>('');

  // Lead chat reply state
  const [activeLeadForReply, setActiveLeadForReply] = useState<TelegramLead | null>(null);
  const [pendingLeadAssignments, setPendingLeadAssignments] = useState<Record<string, string>>({});
  const [savingLeadAssignmentId, setSavingLeadAssignmentId] = useState<string | null>(null);
  const activeLeadForReplyIdRef = useRef<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [savingPropertyNote, setSavingPropertyNote] = useState(false);
  const [propertyNoteError, setPropertyNoteError] = useState('');

  // Keep the open conversation panel aligned with refreshed lead data.
  useEffect(() => {
    if (!activeLeadForReply) return;
    const latestLead = leads.find((lead) => lead.id === activeLeadForReply.id);
    if (!latestLead) {
      activeLeadForReplyIdRef.current = null;
      setActiveLeadForReply(null);
      setReplyText('');
      setPropertyNoteError('');
      return;
    }
    activeLeadForReplyIdRef.current = latestLead.id;
    setActiveLeadForReply((current) => current?.id === latestLead.id && current !== latestLead ? latestLead : current);
  }, [leads, activeLeadForReply]);

  // Strict Password Protection & RBAC check for Admin
  if (!currentUser || currentUser.role !== 'admin') {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16">
        <div className="bg-white rounded-3xl shadow-xl border border-rose-200 overflow-hidden text-center p-8 sm:p-12">
          <div className="w-16 h-16 bg-rose-50 text-rose-600 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-rose-100">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <span className="text-xs font-mono font-bold text-rose-700 bg-rose-50 px-3 py-1 rounded-full uppercase tracking-wider border border-rose-200">
            Restricted Administrative Area
          </span>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 mt-3">
            Admin Authentication & Password Required
          </h2>
          <p className="text-slate-600 text-sm max-w-lg mx-auto mt-2 mb-8">
            This control center provides administrative control over service pricing, CMS website content, partner assignments, customer data, and GST invoicing.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              onClick={() => openAuthModal('admin')}
              className="w-full sm:w-auto bg-rose-600 hover:bg-rose-700 text-white font-bold px-6 py-3 rounded-xl text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              <span>Enter Admin Password</span>
            </button>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-100 max-w-md mx-auto">
            <p className="text-xs text-slate-500 mb-2 font-medium">Official Admin Account:</p>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-700 flex items-center justify-between">
              <div>
                <span className="font-bold text-slate-900">Admin</span> (Executive Director)
                <div className="text-[11px] text-slate-500 font-mono">admin@klickkar.com</div>
              </div>
              <button
                onClick={() => openAuthModal('admin')}
                className="bg-rose-600 text-white text-[11px] font-bold px-2.5 py-1 rounded-lg hover:bg-rose-700 cursor-pointer"
              >
                Log In
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }


  // Invoice metrics use successfully collected amounts, not full invoice totals.
  const { paidRevenue: totalRevenue, outstandingReceivables: pendingRevenue } =
    calculateInvoiceRevenueTotals(invoices);

  const activeBookingsCount = bookings.filter(
    (b) => !['Completed', 'Cancelled', 'Rejected'].includes(b.status)
  ).length;

  const knownLeadPhones = new Set(
    leads.map((lead) => lead.phone.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '')).filter(Boolean)
  );
  const unlistedAiLeadPhones = new Set(
    aiSessions
      .map((session) => session.leadCaptured?.phone || '')
      .map((phone) => phone.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, ''))
      .filter((phone) => phone && !knownLeadPhones.has(phone))
  );
  const totalLeadsCount = leads.length + unlistedAiLeadPhones.size;

  const filteredLeads = leads.filter((lead) => {
    const query = searchTerm.trim().toLowerCase();
    const matchesSearch = !query || [lead.name, lead.phone, lead.serviceRequired, lead.location]
      .some((value) => String(value || '').toLowerCase().includes(query));
    const matchesStatus = leadStatusFilter === 'All' || lead.status === leadStatusFilter;
    const matchesSource = leadSourceFilter === 'All'
      || (leadSourceFilter === 'Property For Sale' && lead.source === 'property_marketplace')
      || (leadSourceFilter === 'Website Contact Form' && lead.source === 'contact_form')
      || (leadSourceFilter === 'AI Chat' && lead.source === 'ai_chat')
      || (leadSourceFilter === 'Telegram' && lead.source === 'telegram')
      || (leadSourceFilter === 'Other' && !['property_marketplace', 'contact_form', 'ai_chat', 'telegram'].includes(lead.source || ''));
    return matchesSearch && matchesStatus && matchesSource;
  });

  const exportFilteredLeads = async () => {
    if (isExportingLeads) return;
    setIsExportingLeads(true);
    const params = new URLSearchParams({ source: leadSourceFilter, status: leadStatusFilter, search: searchTerm.trim() });
    try {
      const response = await fetch(`/api/properties/enquiries/admin/export.csv?${params.toString()}`, {
        method: 'GET', credentials: 'same-origin', headers: { Accept: 'text/csv' },
      });
      if (!response.ok) {
        const errorBody = await response.json().catch(() => null);
        throw new Error(errorBody?.error || 'Unable to export enquiries. Please try again.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `klickkar-enquiries-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Unable to export enquiries.');
    } finally {
      setIsExportingLeads(false);
    }
  };

  // Handlers for Services
  const importableServiceDraftCount = getServiceDraftImportCount(services, HOME_SERVICE_DRAFTS);
  const handleImportServiceDrafts = () => {
    if (importableServiceDraftCount === 0) {
      setServiceImportMessage(services.length >= 200
        ? 'Service catalogue limit reached (200 entries). Delete an entry before importing more.'
        : 'All available service drafts are already in the catalogue.');
      return;
    }
    if (!window.confirm(`Import ${importableServiceDraftCount} new service entries across AC Services, Maintenance, Security, Renovation and Construction as unpublished drafts with Price on Request?`)) return;
    const count = importServiceDrafts(HOME_SERVICE_DRAFTS);
    setServiceImportMessage(count > 0
      ? `${count} draft services added. Review each entry before publishing.`
      : 'No draft services were added. The catalogue may already contain these entries or have reached its 200-entry limit.');
  };

  const openNewServiceModal = () => {
    setServiceValidationError('');
    setEditingService(null);
    setServiceName('');
    setServiceCategory('Prefabrication');
    setServiceHsn('');
    setServicePrice(0);
    setServiceUnit('per project');
    setServiceImg('');
    setServiceDesc('');
    setServiceFeatures('');
    setServicePopular(false);
    setServicePriceOnRequest(true);
    setServiceEstimatedDuration('');
    setServiceBenefits('');
    setServiceIncluded('');
    setServiceExcluded('');
    setServiceProcess('');
    setServiceFaqs('');
    setServiceIndicativeMin('');
    setServiceIndicativeMax('');
    setServicePricingNote('');
    setShowServiceModal(true);
  };

  const openEditServiceModal = (s: ServiceItem) => {
    setServiceValidationError('');
    setEditingService(s);
    setServiceName(s.name);
    setServiceCategory(s.category);
    setServiceHsn(s.hsnSac);
    setServicePrice(s.basePrice);
    setServiceUnit(s.unit);
    setServiceImg(s.imageUrl);
    setServiceDesc(s.description);
    setServiceFeatures(s.features.join('\n'));
    setServicePopular(!!s.popular);
    setServicePriceOnRequest(!!s.priceOnRequest);
    setServiceEstimatedDuration(s.estimatedDuration ?? '');
    setServiceBenefits((s.benefits ?? []).join('\n'));
    setServiceIncluded((s.included ?? []).join('\n'));
    setServiceExcluded((s.excluded ?? []).join('\n'));
    setServiceProcess((s.process ?? []).join('\n'));
    setServiceFaqs((s.faqs ?? []).join('\n'));
    setServiceIndicativeMin(s.indicativePriceMin === undefined ? '' : String(s.indicativePriceMin));
    setServiceIndicativeMax(s.indicativePriceMax === undefined ? '' : String(s.indicativePriceMax));
    setServicePricingNote(s.pricingNote ?? '');
    setShowServiceModal(true);
  };

  const handleSaveService = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = serviceName.trim();
    const cleanCategory = serviceCategory.trim();
    const cleanHsn = serviceHsn.trim();
    const cleanUnit = serviceUnit.trim();
    const cleanDescription = serviceDesc.trim();
    const imageUrl = serviceImg.trim();
    const featArray = serviceFeatures
      .split('\n')
      .map((f) => f.trim())
      .filter(Boolean);
    const toLines = (value: string) => value.split('\n').map((entry) => entry.trim()).filter(Boolean);
    const benefits = toLines(serviceBenefits);
    const included = toLines(serviceIncluded);
    const excluded = toLines(serviceExcluded);
    const process = toLines(serviceProcess);
    const faqs = toLines(serviceFaqs);
    const indicativePriceMin = serviceIndicativeMin.trim() === '' ? undefined : Number(serviceIndicativeMin);
    const indicativePriceMax = serviceIndicativeMax.trim() === '' ? undefined : Number(serviceIndicativeMax);
    const estimatedDuration = serviceEstimatedDuration.trim();
    const pricingNote = servicePricingNote.trim();

    if (!editingService && services.length >= 200) {
      setServiceValidationError('Service catalogue limit reached (200 entries). Delete an entry before adding another.');
      return;
    }
    if (!cleanName || cleanName.length > 200) {
      setServiceValidationError('Enter a service name (maximum 200 characters).');
      return;
    }
    if (!cleanCategory || cleanCategory.length > 120 || cleanHsn.length > 40 || cleanUnit.length > 80 || cleanDescription.length > 4000) {
      setServiceValidationError('Check category, HSN/SAC, pricing unit and description lengths.');
      return;
    }
    if (!Number.isFinite(servicePrice) || servicePrice < 0) {
      setServiceValidationError('Base price must be a valid non-negative amount.');
      return;
    }
    if (imageUrl) {
      try {
        const parsedImageUrl = new URL(imageUrl);
        if (parsedImageUrl.protocol !== 'https:' || parsedImageUrl.username || parsedImageUrl.password || imageUrl.length > 2048) throw new Error('invalid');
      } catch {
        setServiceValidationError('Use a valid public HTTPS image URL.');
        return;
      }
    }
    if (featArray.length > 50 || featArray.some((feature) => feature.length > 500)) {
      setServiceValidationError('Add up to 50 features, with no more than 500 characters each.');
      return;
    }
    const detailLists = [benefits, included, excluded, process, faqs];
    if (detailLists.some((list) => list.length > 30 || list.some((entry) => entry.length > 1000))) {
      setServiceValidationError('Each service detail list supports up to 30 entries, with 1,000 characters per entry.');
      return;
    }
    if (estimatedDuration.length > 120 || pricingNote.length > 500) {
      setServiceValidationError('Estimated duration must be under 120 characters and pricing note under 500 characters.');
      return;
    }
    if ((indicativePriceMin !== undefined && (!Number.isFinite(indicativePriceMin) || indicativePriceMin < 0))
      || (indicativePriceMax !== undefined && (!Number.isFinite(indicativePriceMax) || indicativePriceMax < 0))
      || (indicativePriceMin !== undefined && indicativePriceMax !== undefined && indicativePriceMax < indicativePriceMin)) {
      setServiceValidationError('Enter valid indicative price bounds; the maximum must be greater than or equal to the minimum.');
      return;
    }
    setServiceValidationError('');

    if (editingService) {
      updateService({
        ...editingService,
        name: cleanName,
        category: cleanCategory,
        hsnSac: cleanHsn,
        basePrice: Number(servicePrice),
        unit: cleanUnit,
        imageUrl,
        description: cleanDescription,
        features: featArray,
        popular: servicePopular,
        priceOnRequest: servicePriceOnRequest,
        estimatedDuration,
        benefits,
        included,
        excluded,
        process,
        faqs,
        indicativePriceMin,
        indicativePriceMax,
        pricingNote,
      });
    } else {
      try {
        addService({
          name: cleanName,
          category: cleanCategory,
          hsnSac: cleanHsn,
          basePrice: Number(servicePrice),
          unit: cleanUnit,
          imageUrl,
          description: cleanDescription,
          features: featArray,
          popular: servicePopular,
          priceOnRequest: servicePriceOnRequest,
          published: false,
          estimatedDuration,
          benefits,
          included,
          excluded,
          process,
          faqs,
          indicativePriceMin,
          indicativePriceMax,
          pricingNote,
        });
      } catch (error) {
        setServiceValidationError(error instanceof Error ? error.message : 'Unable to add service.');
        return;
      }
    }
    setShowServiceModal(false);
  };

  // Handlers for Offers
  const handleSaveOffer = (e: React.FormEvent) => {
    e.preventDefault();
    if (offers.length >= MAX_OFFER_CATALOG_ITEMS) {
      setOfferValidationError(`Offer limit reached (${MAX_OFFER_CATALOG_ITEMS} entries). Delete an existing offer before creating another.`);
      return;
    }
    const cleanCode = offerCode.trim().toUpperCase();
    const cleanTitle = offerTitle.trim();
    const cleanDescription = offerDesc.trim();
    const cleanPercent = Number(offerPercent);
    const cleanMax = Number(offerMax);
    const validDate = isValidDateOnly(offerValidTill);

    if (!/^[A-Z0-9_-]{2,80}$/.test(cleanCode)) {
      setOfferValidationError('Coupon code must be 2–80 letters, numbers, hyphens or underscores.');
      return;
    }
    if (offers.some((offer) => offer.code.trim().toUpperCase() === cleanCode)) {
      setOfferValidationError('This coupon code already exists. Use a unique code.');
      return;
    }
    if (!cleanTitle || cleanTitle.length > 200 || cleanDescription.length > 2000) {
      setOfferValidationError('Enter a title up to 200 characters and description up to 2,000 characters.');
      return;
    }
    if (!Number.isFinite(cleanPercent) || cleanPercent < 1 || cleanPercent > 50) {
      setOfferValidationError('Discount must be between 1% and 50%.');
      return;
    }
    if (!Number.isFinite(cleanMax) || cleanMax < 0) {
      setOfferValidationError('Maximum discount cap must be a valid non-negative amount.');
      return;
    }
    if (!validDate || offerValidTill < getTodayDateOnly()) {
      setOfferValidationError('Choose a valid offer expiry date that is today or later.');
      return;
    }
    setOfferValidationError('');
    try {
      addOffer({
        code: cleanCode,
        title: cleanTitle,
        discountPercentage: cleanPercent,
        maxDiscount: cleanMax,
        description: cleanDescription,
        validUntil: offerValidTill,
        active: true,
      });
    } catch (error) {
      setOfferValidationError(error instanceof Error ? error.message : 'Unable to create offer.');
      return;
    }
    setShowOfferModal(false);
    setOfferCode('');
    setOfferTitle('');
    setOfferDesc('');
    setOfferValidTill(getDefaultOfferExpiryDate());
    setOfferValidationError('');
  };

  // Handlers for Content CMS
  const updateTestimonialDraft = (index: number, patch: Partial<SiteTestimonial>) => {
    setTestimonialsDraft((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
  };

  const updateClientDraft = (index: number, patch: Partial<SiteClient>) => {
    setClientsDraft((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
  };

  const updateGalleryDraft = (index: number, patch: Partial<SiteGalleryItem>) => {
    const currentItem = galleryDraft[index];
    if (currentItem && patch.imageUrl !== undefined && patch.imageUrl !== currentItem.imageUrl) {
      setGalleryPreviewStatuses((statuses) => {
        const next = { ...statuses };
        delete next[currentItem.id];
        return next;
      });
    }
    setGalleryDraft((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
  };

  const handleSaveGallery = (e: React.FormEvent) => {
    e.preventDefault();
    const galleryItems = galleryDraft.map((item) => ({
      ...item,
      id: item.id.trim(),
      title: item.title.trim(),
      imageUrl: item.imageUrl.trim(),
      imageAlt: item.imageAlt?.trim() || item.title.trim(),
      description: item.description?.trim() || '',
    }));
    const ids = galleryItems.map((item) => item.id);
    const invalidImage = galleryItems.some((item) => {
      // Unpublished draft entries may be saved before an image is ready.
      // Any supplied URL must still be a credential-free HTTPS URL.
      if (item.active === false && !item.imageUrl) return false;
      try {
        const url = new URL(item.imageUrl);
        return url.protocol !== 'https:' || !!url.username || !!url.password;
      } catch { return true; }
    });
    if (galleryItems.some((item) => !item.id || !item.title) || new Set(ids).size !== ids.length) {
      setGalleryValidationError('Each gallery item needs a unique ID and project title.');
      return;
    }
    if (invalidImage) {
      setGalleryValidationError('Use a valid public HTTPS image URL for every gallery item.');
      return;
    }
    if (galleryItems.some((item) => item.active !== false && (galleryPreviewStatuses[item.id]?.status !== 'loaded' || galleryPreviewStatuses[item.id]?.url !== item.imageUrl))) {
      setGalleryValidationError('Wait until every published image preview has loaded successfully. If a preview fails, use a public direct HTTPS image URL; Google Drive sharing links may not work as image sources.');
      return;
    }
    if (galleryItems.length > 100) {
      setGalleryValidationError('Gallery can contain up to 100 items.');
      return;
    }
    updateSiteContent({ galleryItems });
    setGalleryValidationError('');
  };

  const handleSaveContentCMS = (e: React.FormEvent) => {
    e.preventDefault();
    const testimonials = testimonialsDraft.map((item) => ({ ...item, id: item.id.trim(), quote: item.quote.trim(), author: item.author.trim() }));
    const clients = clientsDraft.map((item) => ({ ...item, id: item.id.trim(), name: item.name.trim() }));
    const propertyCategories = propertyCategoryDraft.map((item) => ({
      ...item,
      title: item.title.trim(),
      description: item.description.trim(),
      imageUrl: item.imageUrl.trim(),
      imageAlt: item.imageAlt.trim(),
    }));
    const expectedPropertyCategories = INITIAL_PROPERTY_CATEGORY_CONTENT.map((item) => item.value);
    const hasDuplicateIds = (items: Array<{ id: string }>) => new Set(items.map((item) => item.id)).size !== items.length;
    if (testimonials.length > 100 || clients.length > 100) {
      setContentValidationError('You can publish up to 100 testimonials and 100 clients.');
      setContentSavedMsg(false);
      return;
    }
    if (testimonials.some((item) => !item.id || !item.quote || !item.author) || hasDuplicateIds(testimonials)) {
      setContentValidationError('Each testimonial needs a unique ID, approved quote, and author.');
      setContentSavedMsg(false);
      return;
    }
    if (testimonials.some((item) => item.rating !== undefined && (!Number.isInteger(item.rating) || item.rating < 1 || item.rating > 5))) {
      setContentValidationError('Testimonial ratings must be whole numbers from 1 to 5.');
      setContentSavedMsg(false);
      return;
    }
    if (clients.some((item) => !item.id || !item.name) || hasDuplicateIds(clients)) {
      setContentValidationError('Each client needs a unique ID and name.');
      setContentSavedMsg(false);
      return;
    }
    const categoryValues = propertyCategories.map((item) => item.value);
    if (propertyCategories.length !== expectedPropertyCategories.length
      || new Set(categoryValues).size !== expectedPropertyCategories.length
      || expectedPropertyCategories.some((value) => !categoryValues.includes(value))) {
      setContentValidationError('All five property categories must be present exactly once.');
      setContentSavedMsg(false);
      return;
    }
    const invalidPropertyCategory = propertyCategories.some((item) => {
      if (!item.title || item.title.length > 120 || !item.description || item.description.length > 1500 || !item.imageAlt || item.imageAlt.length > 200) return true;
      try {
        const url = new URL(item.imageUrl);
        return url.protocol !== 'https:' || !!url.username || !!url.password;
      } catch { return true; }
    });
    if (invalidPropertyCategory) {
      setContentValidationError('Each property category needs a title, description, image alt text and a valid public HTTPS image URL.');
      setContentSavedMsg(false);
      return;
    }
    if (contentForm.propertyPageHeadline && contentForm.propertyPageHeadline.length > 200) {
      setContentValidationError('Property page headline must be 200 characters or fewer.');
      setContentSavedMsg(false);
      return;
    }
    if (contentForm.propertyPageIntroduction && contentForm.propertyPageIntroduction.length > 1500) {
      setContentValidationError('Property page introduction must be 1,500 characters or fewer.');
      setContentSavedMsg(false);
      return;
    }
    updateSiteContent({ ...contentForm, testimonials, clients, propertyCategories });
    setContentValidationError('');
    setContentSavedMsg(true);
    setTimeout(() => setContentSavedMsg(false), 3000);
  };

  // Keep each new account form isolated from the previous account's contact details.
  const resetNewUserForm = () => {
    setNewUserName('');
    setNewUserEmail('');
    setNewUserPass('');
    setNewUserRole('provider');
    setNewUserPartnerType('vendor');
    setNewUserPhone('+91 ');
    setNewUserCompany('');
  };

  // Handlers for User RBAC
  const handleSaveNewUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserName.trim() || !newUserEmail.trim() || newUserPass.length < 12 || userActionLoading) return;
    setUserActionLoading(true);
    setUserActionError('');
    try {
      await addUser({
        name: newUserName.trim(),
        email: newUserEmail.toLowerCase().trim(),
        password: newUserPass,
        role: newUserRole,
        ...(newUserRole === 'provider' ? { partnerType: newUserPartnerType } : {}),
        phone: newUserPhone,
        companyName: newUserCompany,
        status: 'Active',
      });
      setShowUserModal(false);
      resetNewUserForm();
    } catch (error) {
      setUserActionError(error instanceof Error ? error.message : 'Unable to create user account.');
    } finally {
      setUserActionLoading(false);
    }
  };

  const handleSavePartnerType = async (userId: string, partnerType: NonNullable<UserAccount['partnerType']>) => {
    if (savingPartnerTypeId) return;
    setSavingPartnerTypeId(userId);
    setUserActionError('');
    try {
      await updateUserPartnerType(userId, partnerType);
      setPendingPartnerTypes((previous) => {
        const next = { ...previous };
        delete next[userId];
        return next;
      });
    } catch (error) {
      setUserActionError(error instanceof Error ? error.message : 'Unable to update Partner type.');
    } finally {
      setSavingPartnerTypeId(null);
    }
  };

  const handleReviewSiteVisitProposal = async (bookingId: string, decision: 'confirmed' | 'declined') => {
    if (savingSiteVisitReviewId) return;
    const message = decision === 'confirmed'
      ? 'Confirm this Partner site visit proposal? The Partner will see the confirmation in their portal.'
      : 'Decline this site visit proposal? The Partner will be asked to submit a revised visit window.';
    if (!window.confirm(message)) return;
    setSavingSiteVisitReviewId(bookingId);
    setSiteVisitReviewError('');
    try {
      await reviewBookingSiteVisitProposal(
        bookingId,
        decision,
        decision === 'declined' ? 'Please coordinate a revised visit window with KlickKar operations.' : '',
      );
    } catch (error) {
      setSiteVisitReviewError(error instanceof Error ? error.message : 'Unable to review the site visit proposal.');
    } finally {
      setSavingSiteVisitReviewId(null);
    }
  };

  const handleCreateCustomInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidGstPlaceOfSupply(newInvPlaceOfSupply)) {
      window.alert('Please select the actual place of supply before calculating GST. No state will be assumed.');
      return;
    }

    if (pendingInvoiceQuotationId) {
      try {
        const invoice = await createInvoiceFromBookingOrQuote(undefined, pendingInvoiceQuotationId, {
          placeOfSupply: newInvPlaceOfSupply,
          paymentStatus: 'Unpaid',
        });
        setShowCreateInvoiceModal(false);
        setPendingInvoiceQuotationId(null);
        setSelectedInvoice(invoice);
      } catch (error) {
        window.alert(error instanceof Error ? error.message : 'Invoice could not be created from this quotation.');
      }
      return;
    }

    if (!newInvCustomer.trim() || !newInvAddress.trim() || !newInvDesc.trim() || !Number.isFinite(newInvAmount) || newInvAmount <= 0) {
      window.alert('Please enter the customer name, billing address, item description and a valid amount before creating the invoice.');
      return;
    }
    if (newInvGstRate === '' || !Number.isFinite(newInvGstRate) || newInvGstRate < 0 || newInvGstRate > 28) {
      window.alert('Please enter the GST rate confirmed for this service / HSN-SAC before creating the invoice.');
      return;
    }
    const stateCode = newInvPlaceOfSupply.slice(0, 2);
    const gstBreak = calculateGSTBreakdown(newInvAmount, stateCode, newInvGstRate);

    const items: InvoiceItem[] = [
      {
        id: `item-${Date.now()}`,
        description: newInvDesc,
        hsnSac: newInvHsn,
        quantity: 1,
        unit: 'Job',
        unitPrice: newInvAmount,
        taxableValue: newInvAmount,
        gstRate: newInvGstRate,
        cgstRate: gstBreak.cgstRate,
        cgstAmount: gstBreak.cgstAmount,
        sgstRate: gstBreak.sgstRate,
        sgstAmount: gstBreak.sgstAmount,
        igstRate: gstBreak.igstRate,
        igstAmount: gstBreak.igstAmount,
        total: gstBreak.grandTotal,
      },
    ];

    try {
      const newInv = await createInvoiceFromBookingOrQuote(undefined, undefined, {
        customerName: newInvCustomer.trim(),
        customerPhone: newInvPhone,
        customerAddress: newInvAddress,
        customerGstin: newInvGstin,
        placeOfSupply: newInvPlaceOfSupply,
        items,
        paymentStatus: 'Unpaid',
      });
      setShowCreateInvoiceModal(false);
      setSelectedInvoice(newInv);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Invoice could not be created. Please verify the details.');
    }
  };

  const handleSendLeadReply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLeadForReply || !replyText.trim()) return;

    replyToTelegramLead(activeLeadForReply.id, replyText.trim(), 'admin');
    setReplyText('');
    const updated = leads.find((l) => l.id === activeLeadForReply.id);
    if (updated) setActiveLeadForReply(updated);
  };

  const handleSavePropertyLeadNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLeadForReply || activeLeadForReply.id.startsWith('lead-tg-') || activeLeadForReply.telegramChatId || !replyText.trim() || savingPropertyNote) return;
    setSavingPropertyNote(true);
    setPropertyNoteError('');
    const noteText = replyText.trim();
    const leadId = activeLeadForReply.id;
    try {
      const savedNote = await addPropertyLeadNote(leadId, noteText);
      if (activeLeadForReplyIdRef.current === leadId) {
        setActiveLeadForReply((current) => current?.id === leadId ? {
          ...current,
          status: savedNote.status,
          chatHistory: [...current.chatHistory, {
            sender: 'admin',
            message: noteText,
            timestamp: savedNote.timestamp,
          }],
        } : current);
        setReplyText('');
      }
    } catch (cause) {
      if (activeLeadForReplyIdRef.current === leadId) {
        setPropertyNoteError(cause instanceof Error ? cause.message : 'Internal note save nahi ho paya.');
      }
    } finally {
      setSavingPropertyNote(false);
    }
  };

  return (
    <div className="kk-portal-root kk-admin-dashboard max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Top Header & Business KPIs */}
      <div className="kk-portal-hero kk-admin-portal-hero bg-slate-900 text-white rounded-3xl p-6 sm:p-8 shadow-xl border border-slate-800">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold text-rose-400 bg-rose-950 px-2.5 py-0.5 rounded border border-rose-800 uppercase flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Admin Master Control Panel</span>
              </span>
              <span className="text-xs text-slate-400">Noida Head Office</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white mt-1">
              KlickKar.com Enterprise Operations
            </h1>
            <p className="text-xs text-slate-400 font-mono mt-0.5">
              Legal: {settings.legalEntity} • GSTIN: {settings.gstin} • Kotak Bank A/C: {settings.bankAccount.accountNumber ? maskBankAccountNumber(settings.bankAccount.accountNumber) : 'Not configured'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <button
              onClick={() => setShowCreateInvoiceModal(true)}
              className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Generate GST Invoice</span>
            </button>
            <button
              onClick={openNewServiceModal}
              disabled={services.length >= 200}
              title={services.length >= 200 ? 'Maximum 200 services reached' : undefined}
              className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold px-3.5 py-2.5 rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Service</span>
            </button>
            <button
              onClick={async () => {
                const confirmed = window.confirm(
                  'Reset browser demo data and sign out? Server-backed CMS content, property listings and enquiries will remain unchanged.'
                );
                if (!confirmed) return;
                try {
                  await resetAllData();
                } catch (error) {
                  window.alert(error instanceof Error ? error.message : 'Reset could not be completed.');
                }
              }}
              className="bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs px-3 py-2.5 rounded-xl border border-slate-700 transition-all cursor-pointer"
              title="Reset browser demo data only; server-backed records are preserved. Signs you out."
            >
              Reset Demo Data
            </button>
          </div>
        </div>

        {/* 4 Key Business Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-6">
          <div className="bg-slate-800/80 p-4 rounded-2xl border border-slate-700/80">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Collected GST Revenue</span>
              <TrendingUp className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-xl sm:text-2xl font-black font-mono text-emerald-400 mt-1">
              {formatINR(totalRevenue)}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">Successful invoice payments</div>
          </div>

          <div className="bg-slate-800/80 p-4 rounded-2xl border border-slate-700/80">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Receivables / Unpaid</span>
              <Clock className="w-4 h-4 text-amber-400" />
            </div>
            <div className="text-xl sm:text-2xl font-black font-mono text-amber-400 mt-1">
              {formatINR(pendingRevenue)}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">Outstanding Invoices</div>
          </div>

          <div className="bg-slate-800/80 p-4 rounded-2xl border border-slate-700/80">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Active Work Orders</span>
              <FileCheck2 className="w-4 h-4 text-sky-400" />
            </div>
            <div className="text-xl sm:text-2xl font-black font-mono text-sky-400 mt-1">
              {activeBookingsCount}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">Assigned to Partners</div>
          </div>

          <div className="bg-slate-800/80 p-4 rounded-2xl border border-slate-700/80">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Captured Leads</span>
              <Bot className="w-4 h-4 text-rose-400" />
            </div>
            <div className="text-xl sm:text-2xl font-black font-mono text-rose-400 mt-1">
              {totalLeadsCount}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">Telegram & AI Chat</div>
          </div>
        </div>
      </div>

      {/* Main Navigation Tabs */}
      <div role="tablist" aria-label="Administrator sections" className="kk-admin-nav-grid grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-4 gap-2.5 border-b border-slate-200 pb-4">
        <button
          role="tab"
          aria-selected={activeTab === 'overview'}
          onClick={() => setActiveTab('overview')}
          className={`kk-admin-nav-tab min-w-0 w-full min-h-11 justify-start px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-normal text-left cursor-pointer transition-all flex items-center gap-2 ${
            activeTab === 'overview'
              ? 'bg-rose-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <TrendingUp className="w-4 h-4" />
          <span>Analytics & Reports</span>
        </button>

        <button
          role="tab"
          aria-selected={activeTab === 'property'}
          onClick={() => setActiveTab('property')}
          className={`kk-admin-nav-tab w-full min-h-11 justify-start px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-normal text-left cursor-pointer transition-all flex items-center gap-2 ${
            activeTab === 'property'
              ? 'bg-rose-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Building2 className="w-4 h-4" />
          <span>Property Inventory</span>
        </button>

        <button
          role="tab"
          aria-selected={activeTab === 'leads'}
          onClick={() => setActiveTab('leads')}
          className={`kk-admin-nav-tab px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-normal min-w-0 cursor-pointer transition-all flex items-center gap-2 ${
            activeTab === 'leads'
              ? 'bg-rose-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Send className="w-4 h-4 text-sky-500" />
          <span>Real Estate Enquiries / Leads ({leads.length})</span>
        </button>

        <button
          role="tab"
          aria-selected={activeTab === 'services'}
          onClick={() => setActiveTab('services')}
          className={`kk-admin-nav-tab px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-normal min-w-0 cursor-pointer transition-all flex items-center gap-2 ${
            activeTab === 'services'
              ? 'bg-rose-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Services CMS ({services.length})</span>
        </button>



        <button
          role="tab"
          aria-selected={activeTab === 'gallery'}
          onClick={() => setActiveTab('gallery')}
          className={`kk-admin-nav-tab px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-normal min-w-0 cursor-pointer transition-all flex items-center gap-2 ${
            activeTab === 'gallery'
              ? 'bg-rose-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Image className="w-4 h-4" />
          <span>Gallery Portfolio ({siteContent.galleryItems?.length ?? 0})</span>
        </button>

        <button
          role="tab"
          aria-selected={activeTab === 'content_offers'}
          onClick={() => setActiveTab('content_offers')}
          className={`kk-admin-nav-tab px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-normal min-w-0 cursor-pointer transition-all flex items-center gap-2 ${
            activeTab === 'content_offers'
              ? 'bg-rose-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Globe className="w-4 h-4" />
          <span>Website Content & Offers</span>
        </button>

                <button role="tab" aria-selected={activeTab === 'info_pages'} onClick={() => setActiveTab('info_pages')} className={activeTab === 'info_pages' ? 'kk-admin-nav-tab min-w-0 w-full min-h-11 justify-start px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-normal text-left flex items-center gap-2 bg-rose-600 text-white shadow-sm' : 'kk-admin-nav-tab min-w-0 w-full min-h-11 justify-start px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-normal text-left flex items-center gap-2 text-slate-600 hover:bg-slate-100'}>
          <FileText className="w-4 h-4" /><span>FAQs, Blog & Policies CMS</span>
        </button>
        <button
          role="tab"
          aria-selected={activeTab === 'bookings'}
          onClick={() => setActiveTab('bookings')}
          className={`kk-admin-nav-tab px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-normal min-w-0 cursor-pointer transition-all flex items-center gap-2 ${
            activeTab === 'bookings'
              ? 'bg-rose-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Bookings & Partners ({bookings.length})</span>
        </button>

        <button
          role="tab"
          aria-selected={activeTab === 'invoices'}
          onClick={() => setActiveTab('invoices')}
          className={`kk-admin-nav-tab px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-normal min-w-0 cursor-pointer transition-all flex items-center gap-2 ${
            activeTab === 'invoices'
              ? 'bg-rose-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <FileCheck2 className="w-4 h-4" />
          <span>GST Invoices ({invoices.length})</span>
        </button>

        <button
          role="tab"
          aria-selected={activeTab === 'quotations'}
          onClick={() => setActiveTab('quotations')}
          className={`kk-admin-nav-tab px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-normal min-w-0 cursor-pointer transition-all flex items-center gap-2 ${
            activeTab === 'quotations'
              ? 'bg-rose-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Quotations ({quotations.length})</span>
        </button>



        <button
          role="tab"
          aria-selected={activeTab === 'users_rbac'}
          onClick={() => setActiveTab('users_rbac')}
          className={`kk-admin-nav-tab px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-normal min-w-0 cursor-pointer transition-all flex items-center gap-2 ${
            activeTab === 'users_rbac'
              ? 'bg-rose-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Users & RBAC ({users.length})</span>
        </button>

        <button
          role="tab"
          aria-selected={activeTab === 'settings'}
          onClick={() => setActiveTab('settings')}
          className={`kk-admin-nav-tab px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-normal min-w-0 cursor-pointer transition-all flex items-center gap-2 ${
            activeTab === 'settings'
              ? 'bg-rose-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Settings className="w-4 h-4" />
          <span>Company & Settings</span>
        </button>
      </div>

      {/* TAB 1: OVERVIEW & ANALYTICS */}
            {activeTab === 'property' && <PropertyAdminPanel />}

      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-4">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-blue-600" />
                <span>Financial Performance & Tax Summary</span>
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-center">
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <div className="text-xs text-slate-500">Gross Taxable Value</div>
                  <div className="text-lg font-bold font-mono text-slate-900 mt-1">
                    {formatINR(invoices.reduce((acc, i) => acc + i.taxableAmount, 0))}
                  </div>
                </div>
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <div className="text-xs text-slate-500">GST on Non-cancelled Invoices</div>
                  <div className="text-lg font-bold font-mono text-blue-700 mt-1">
                    {formatINR(invoices
                      .filter((invoice) => invoice.paymentStatus !== 'Cancelled')
                      .reduce((acc, invoice) => acc + invoice.totalCgst + invoice.totalSgst + invoice.totalIgst, 0))}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">Calculated from each invoice’s recorded GST components.</div>
                </div>
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <div className="text-xs text-slate-500">Total Invoiced Amount</div>
                  <div className="text-lg font-bold font-mono text-emerald-700 mt-1">
                    {formatINR(invoices.reduce((acc, i) => acc + i.grandTotal, 0))}
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100">
                <h3 className="text-xs font-bold text-slate-700 uppercase mb-3">Statutory Banking Records</h3>
                <div className="bg-slate-900 text-white p-4 rounded-xl text-xs space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Bank Name:</span>
                    <span className="font-bold">{settings.bankAccount.bankName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Account Holder:</span>
                    <span className="font-bold">{settings.bankAccount.accountHolder}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Current Account Number:</span>
                    <span className="font-mono font-bold text-amber-400">{settings.bankAccount.accountNumber ? maskBankAccountNumber(settings.bankAccount.accountNumber) : "Not configured"}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">IFSC Code:</span>
                    <span className="font-mono font-bold text-amber-400">{settings.bankAccount.ifsc}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Branch Location:</span>
                    <span>{settings.bankAccount.branch}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-4">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-amber-600" />
                <span>Partner Management & Capacity</span>
              </h2>

              <div className="space-y-3">
                {providers.map((p) => (
                  <div key={p.id} className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs">
                    <div className="flex items-center justify-between font-bold text-slate-900">
                      <span>{p.name}</span>
                      <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 text-[10px]">
                        {p.status}
                      </span>
                    </div>
                    <div className="text-[11px] font-semibold text-amber-800 mt-1">
                      {p.partnerType === 'field_sales' ? 'Field Sales' : p.partnerType === 'technician' ? 'Technician' : p.partnerType === 'vendor' ? 'Vendor' : 'Type not set'}
                    </div>
                    <div className="text-slate-500 text-[11px] mt-0.5">
                      {p.specialization.join(', ')}
                    </div>
                    <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-200/60 text-[11px] text-slate-600">
                      <span>Assigned Jobs: {bookings.filter((b) => b.assignedProviderId === p.id).length}</span>
                      <span>Rating: ⭐ {p.rating} / 5</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {!cmsLoaded && ['services', 'gallery', 'content_offers', 'info_pages'].includes(activeTab) && (
        <div role={cmsSaveStatus === 'error' ? 'alert' : 'status'} aria-live="polite" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{cmsSaveStatus === 'error' ? (cmsSaveError || 'Website content could not be loaded. Your edits are paused to prevent overwriting unsaved changes.') : 'Loading the latest shared website content. Editing will be available once it finishes.'}</span>
            {cmsSaveStatus === 'error' && <button type="button" onClick={retryCmsSave} className="rounded-lg border border-amber-400 px-3 py-1.5 text-xs font-bold hover:bg-amber-100">Retry CMS load</button>}
          </div>
        </div>
      )}

      {/* TAB 2: SERVICES CMS */}
      {cmsLoaded && activeTab === 'services' && (
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Service Catalogue Management</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Review draft services, publish approved entries, or add and edit service details. New and imported entries stay hidden until explicitly published.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={handleImportServiceDrafts} disabled={importableServiceDraftCount === 0} title={importableServiceDraftCount === 0 ? 'No new service drafts available or catalogue limit reached' : undefined} className="border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed text-slate-700 font-bold text-xs px-4 py-2 rounded-xl cursor-pointer">
                {importableServiceDraftCount > 0 ? `Import ${importableServiceDraftCount} New Draft Services` : 'No New Draft Services'}
              </button>
              <button
                onClick={openNewServiceModal}
                disabled={services.length >= 200}
                title={services.length >= 200 ? 'Maximum 200 services reached' : undefined}
                className="bg-rose-600 hover:bg-rose-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-xs px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>Add New Service</span>
              </button>
            </div>
          </div>
          {serviceImportMessage && <p role="status" className="text-xs text-emerald-700">{serviceImportMessage}</p>}

          <div className={`rounded-lg border px-3 py-2 text-xs font-semibold ${cmsSaveStatus === 'saved' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : cmsSaveStatus === 'error' ? 'border-rose-200 bg-rose-50 text-rose-700' : cmsSaveStatus === 'saving' ? 'border-blue-200 bg-blue-50 text-blue-700' : 'border-slate-200 bg-slate-50 text-slate-600'}`} role="status">
            {cmsSaveStatus === 'saved' ? 'Service changes synced to shared CMS.' : cmsSaveStatus === 'error' ? 'CMS save failed. Changes are not confirmed as saved.' : cmsSaveStatus === 'saving' ? 'Saving service changes…' : 'Changes will sync after saving.'}
            {cmsSaveStatus === 'error' && <button type="button" onClick={retryCmsSave} className="ml-2 underline">Retry save</button>}
          </div>
          <p className="text-[11px] text-amber-700">
            Important: CMS edits are currently synced to the public website automatically. Only enter content that is approved for public display.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {services.map((s) => (
              <div
                key={s.id}
                className="rounded-2xl border border-slate-200 overflow-hidden flex flex-col justify-between hover:shadow-md transition-shadow bg-white"
              >
                <div>
                  <div className="relative h-44 bg-slate-100 overflow-hidden">
                    {s.imageUrl ? <img src={s.imageUrl} alt={s.name} className="w-full h-full object-cover" /> : <div className="flex h-full items-center justify-center text-xs font-semibold text-slate-400">No image added</div>}
                    <span className="absolute top-2.5 left-2.5 bg-slate-900/80 backdrop-blur-xs text-white text-[10px] font-bold px-2 py-0.5 rounded-full uppercase">
                      {s.category}
                    </span>
                    <span className={`absolute top-2.5 right-2.5 ${s.published === false ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'} text-[10px] font-bold px-2 py-0.5 rounded-full uppercase`}>{s.published === false ? 'Draft' : 'Published'}</span>
                    {s.popular && (
                      <span className="absolute top-10 right-2.5 bg-rose-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full uppercase">
                        Popular
                      </span>
                    )}
                  </div>

                  <div className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-bold text-sm text-slate-900">{s.name}</h3>
                      <span className="text-[10px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">{s.hsnSac ? `HSN: ${s.hsnSac}` : "Classification pending"}</span>
                    </div>

                    <div className="text-xs font-black text-blue-700">
                      {s.priceOnRequest || s.basePrice <= 0 ? 'Price on Request' : <>{formatINR(s.basePrice)} <span className="text-slate-500 font-normal">{s.unit}</span></>}
                    </div>

                    <p className="text-xs text-slate-600 line-clamp-2">{s.description}</p>

                    <div className="pt-2 border-t border-slate-100">
                      <div className="text-[10px] font-bold text-slate-400 uppercase mb-1">Key Features</div>
                      <ul className="text-[11px] text-slate-600 space-y-0.5 list-disc pl-4">
                        {s.features.slice(0, 3).map((f, i) => (
                          <li key={i}>{f}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>

                <div className="p-3 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <button
                    onClick={() => openEditServiceModal(s)}
                    className="text-xs text-blue-700 font-bold hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Edit className="w-3.5 h-3.5" />
                    <span>Edit Service</span>
                  </button>

                  <button type="button" onClick={() => updateService({ ...s, published: s.published === false })} className="text-xs font-bold hover:underline text-emerald-700">
                    {s.published === false ? 'Publish' : 'Unpublish'}
                  </button>
                  <button
                    onClick={() => {
                      if (confirm(`Are you sure you want to delete ${s.name}?`)) {
                        deleteService(s.id);
                      }
                    }}
                    className="text-xs text-rose-600 font-bold hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {cmsLoaded && activeTab === 'gallery' && (
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Gallery Portfolio Management</h2>
              <p className="mt-1 text-xs text-slate-500">Add or remove approved project photos. Changes sync through the shared website CMS.</p>
            </div>
            <span role="status" className={`text-xs font-bold px-3 py-1 rounded-lg border ${
              cmsSaveStatus === 'saved' ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                : cmsSaveStatus === 'error' ? 'text-rose-700 bg-rose-50 border-rose-200'
                  : cmsSaveStatus === 'saving' ? 'text-blue-700 bg-blue-50 border-blue-200'
                    : 'text-slate-600 bg-slate-50 border-slate-200'
            }`}>{cmsSaveStatus === 'saved' ? 'Synced' : cmsSaveStatus === 'error' ? 'Save failed' : cmsSaveStatus === 'saving' ? 'Saving…' : 'Ready'}</span>
            {cmsSaveStatus === 'error' && <button type="button" onClick={retryCmsSave} className="text-xs font-semibold text-rose-700 underline">Retry save</button>}
          </div>
          {cmsSaveStatus === 'error' && cmsSaveError && (
            <p role="alert" aria-live="polite" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              <span className="font-bold">CMS sync detail:</span> {cmsSaveError}
            </p>
          )}
          <form onSubmit={handleSaveGallery} className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-slate-600">Five portfolio categories: Prefabrication, Fabrication, Automation, Security and Services.</p>
              <button type="button" onClick={() => setGalleryDraft((items) => [...items, {
                id: `gallery-${Date.now()}-${items.length}`, title: '', category: 'Prefabrication',
                imageUrl: '', imageAlt: '', description: '', active: true,
              }])} disabled={galleryDraft.length >= 100} className="shrink-0 rounded-lg bg-slate-900 px-3 py-2 text-[11px] font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">Add project photo</button>
            </div>
            {galleryDraft.length === 0 && <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">No portfolio photos added. Add an approved project image URL to publish it.</p>}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {galleryDraft.map((item, index) => {
                const galleryPreviewUrl = getCredentialFreeHttpsImageUrl(item.imageUrl);
                return (
                <section key={item.id} className="space-y-2 rounded-xl border border-slate-200 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-500">PROJECT PHOTO {index + 1}</span>
                    <button type="button" onClick={() => setGalleryDraft((items) => items.filter((_, itemIndex) => itemIndex !== index))} aria-label={`Remove project photo ${index + 1}: ${item.title.trim() || "untitled"}`} className="text-[11px] font-semibold text-rose-600">Remove</button>
                  </div>
                  <input aria-label={`Project photo ${index + 1} title`} value={item.title} onChange={(e) => updateGalleryDraft(index, { title: e.target.value })} placeholder="Project title" maxLength={200} className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900" />
                  <select aria-label={`Gallery category for project photo ${index + 1}`} value={item.category} onChange={(e) => updateGalleryDraft(index, { category: e.target.value as SiteGalleryCategory })} className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900">
                    {(['Prefabrication', 'Fabrication', 'Automation', 'Security', 'Services'] as SiteGalleryCategory[]).map((category) => <option key={category} value={category}>{category}</option>)}
                  </select>
                  <input aria-label={`Public HTTPS image URL for project photo ${index + 1}`} type="url" maxLength={2048} value={item.imageUrl} onChange={(e) => updateGalleryDraft(index, { imageUrl: e.target.value })} placeholder="https://… public image URL" className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900" />
                  <input aria-label={`Accessible image description for project photo ${index + 1}`} type="text" value={item.imageAlt ?? ''} onChange={(e) => updateGalleryDraft(index, { imageAlt: e.target.value })} placeholder="Image alt text (defaults to project title)" maxLength={300} className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900" />
                  <textarea aria-label={`Description for project photo ${index + 1}`} rows={2} value={item.description ?? ''} onChange={(e) => updateGalleryDraft(index, { description: e.target.value })} placeholder="Short project description (optional)" maxLength={2000} className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900" />
                  <label className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={item.active !== false} onChange={(e) => updateGalleryDraft(index, { active: e.target.checked })} /> Published on website</label>
                  {galleryPreviewUrl && (
                    <div className="space-y-1">
                      <img
                        key={`${item.id}:${galleryPreviewUrl}`}
                        src={galleryPreviewUrl}
                        alt={item.imageAlt?.trim() || item.title || 'Gallery preview'}
                        loading="eager"
                        onLoad={() => {
                          setGalleryPreviewStatuses((statuses) => ({ ...statuses, [item.id]: { url: item.imageUrl.trim(), status: 'loaded' } }));
                        }}
                        onError={() => {
                          setGalleryPreviewStatuses((statuses) => ({ ...statuses, [item.id]: { url: item.imageUrl.trim(), status: 'error' } }));
                        }}
                        className="max-h-40 w-full rounded-lg bg-slate-100 object-cover"
                      />
                      {galleryPreviewStatuses[item.id]?.url === item.imageUrl.trim() && galleryPreviewStatuses[item.id]?.status === 'error' && (
                        <p role="alert" className="text-[11px] font-medium text-rose-700">Image preview failed to load. Check public access and use a direct HTTPS image URL.</p>
                      )}
                    </div>
                  )}
                </section>
                );
              })}
            </div>
            {galleryValidationError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{galleryValidationError}</p>}
            <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
              <button type="submit" className="rounded-xl bg-rose-600 px-6 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-rose-700">Save Gallery Changes</button>
              <span className="text-[11px] text-slate-500">Only public HTTPS image links are accepted. No image files are uploaded by this form.</span>
            </div>
          </form>
        </div>
      )}

      {/* TAB 3: WEBSITE CONTENT & OFFERS CMS */}
      {cmsLoaded && activeTab === 'content_offers' && (
        <div className="space-y-6">
          {/* Website Content Editor */}
          <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Globe className="w-5 h-5 text-blue-600" />
                  <span>Website Content CMS (Home, Banners & About Us)</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Live updates to headlines, banner text, and corporate descriptions.
                </p>
              </div>
              {cmsSaveStatus !== 'idle' && (
                <span
                  role="status"
                  aria-live="polite"
                  className={`text-xs font-bold px-3 py-1 rounded-lg border ${
                    cmsSaveStatus === 'saved'
                      ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                      : cmsSaveStatus === 'error'
                        ? 'text-rose-700 bg-rose-50 border-rose-200'
                        : 'text-blue-700 bg-blue-50 border-blue-200'
                  }`}
                >
                  {cmsSaveStatus === 'saving' ? 'Saving changes…' : cmsSaveStatus === 'saved' ? '✓ Changes synced' : 'Save failed'}
                </span>
              )}
              {cmsSaveStatus === 'error' && (
                <button
                  type="button"
                  onClick={retryCmsSave}
                  className="text-xs font-bold px-3 py-1 rounded-lg border border-rose-300 text-rose-700 hover:bg-rose-50"
                >
                  Retry
                </button>
              )}
            </div>

            <form onSubmit={handleSaveContentCMS} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Top Announcement Bar</label>
                  <input
                    type="text"
                    value={contentForm.announcementBar}
                    maxLength={4000}
                    onChange={(e) => setContentForm({ ...contentForm, announcementBar: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Hero Tagline</label>
                  <input
                    type="text"
                    value={contentForm.heroTagline}
                    maxLength={4000}
                    onChange={(e) => setContentForm({ ...contentForm, heroTagline: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Hero Main Headline</label>
                <input
                  type="text"
                  value={contentForm.heroHeadline}
                  maxLength={4000}
                  onChange={(e) => setContentForm({ ...contentForm, heroHeadline: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 font-bold focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Hero Subheadline</label>
                <textarea
                  rows={2}
                  value={contentForm.heroSubheadline}
                  maxLength={4000}
                  onChange={(e) => setContentForm({ ...contentForm, heroSubheadline: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500"
                ></textarea>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">About Us Section Headline</label>
                  <input
                    type="text"
                    value={contentForm.aboutHeadline}
                    maxLength={4000}
                    onChange={(e) => setContentForm({ ...contentForm, aboutHeadline: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Footer Statutory Notice</label>
                  <input
                    type="text"
                    value={contentForm.footerNotice}
                    maxLength={4000}
                    onChange={(e) => setContentForm({ ...contentForm, footerNotice: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>
              </div>

              <section className="space-y-3 rounded-xl border border-slate-200 p-4">
                <div>
                  <h3 className="font-bold text-slate-700 uppercase">KlickKar Property page heading</h3>
                  <p className="text-[11px] text-slate-500">Update the public property page introduction without changing listing records or search categories.</p>
                </div>
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-600">Page headline</span>
                  <input maxLength={200} value={contentForm.propertyPageHeadline ?? 'Properties for Sale'} onChange={(e) => setContentForm({ ...contentForm, propertyPageHeadline: e.target.value })} className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900" />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-600">Page introduction</span>
                  <textarea rows={3} maxLength={1500} value={contentForm.propertyPageIntroduction ?? 'Residential, commercial, industrial, farmhouse aur agricultural property listings. Site inspection aur details ke liye enquiry bhejein.'} onChange={(e) => setContentForm({ ...contentForm, propertyPageIntroduction: e.target.value })} className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900" />
                </label>
              </section>

              <section className="space-y-3 rounded-xl border border-slate-200 p-4" aria-label="Property category card editor">
                <div>
                  <h3 className="font-bold text-slate-700 uppercase">Property category cards</h3>
                  <p className="text-[11px] text-slate-500">Edit the five category-card titles, descriptions and public HTTPS images. Category values and listing filters stay fixed.</p>
                </div>
                <div className="grid gap-3 lg:grid-cols-2">
                  {propertyCategoryDraft.map((item, index) => (
                    <article key={item.value} className="space-y-2 rounded-xl border border-slate-200 p-3">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-blue-700">{item.value}</p>
                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-slate-600">Card title</span>
                        <input aria-label={'Property category ' + (index + 1) + ' title'} maxLength={120} value={item.title} onChange={(e) => setPropertyCategoryDraft((items) => items.map((entry, itemIndex) => itemIndex === index ? { ...entry, title: e.target.value } : entry))} className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900" />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-slate-600">Description</span>
                        <textarea aria-label={'Property category ' + (index + 1) + ' description'} rows={3} maxLength={1500} value={item.description} onChange={(e) => setPropertyCategoryDraft((items) => items.map((entry, itemIndex) => itemIndex === index ? { ...entry, description: e.target.value } : entry))} className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900" />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-slate-600">Image URL (public HTTPS)</span>
                        <input aria-label={'Property category ' + (index + 1) + ' image URL'} type="url" maxLength={2048} value={item.imageUrl} onChange={(e) => setPropertyCategoryDraft((items) => items.map((entry, itemIndex) => itemIndex === index ? { ...entry, imageUrl: e.target.value } : entry))} className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900" placeholder="https://…" />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-slate-600">Image alt text</span>
                        <input aria-label={'Property category ' + (index + 1) + ' image alt text'} maxLength={200} value={item.imageAlt} onChange={(e) => setPropertyCategoryDraft((items) => items.map((entry, itemIndex) => itemIndex === index ? { ...entry, imageAlt: e.target.value } : entry))} className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900" />
                      </label>
                      <InfoPageHeroPreview imageUrl={item.imageUrl} title={item.title} />
                    </article>
                  ))}
                </div>
              </section>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 border-t border-slate-100 pt-4">
                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div><h3 className="font-bold text-slate-700 uppercase">Testimonials</h3><p className="text-[11px] text-slate-500">Only add customer feedback that has been approved for publication.</p></div>
                    <button type="button" onClick={() => setTestimonialsDraft((items) => [...items, { id: `testimonial-${Date.now()}`, quote: '', author: '', active: true }])} disabled={testimonialsDraft.length >= 100} className="shrink-0 rounded-lg bg-slate-900 px-3 py-2 text-[11px] font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">Add testimonial</button>
                  </div>
                  {testimonialsDraft.length === 0 && <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">No testimonials added yet.</p>}
                  {testimonialsDraft.map((item, index) => <div key={item.id || index} className="space-y-2 rounded-xl border border-slate-200 p-3">
                    <div className="flex items-center justify-between"><span className="text-[11px] font-bold text-slate-500">TESTIMONIAL {index + 1}</span><button type="button" onClick={() => setTestimonialsDraft((items) => items.filter((_, itemIndex) => itemIndex !== index))} className="text-[11px] font-semibold text-rose-600">Remove</button></div>
                    <textarea aria-label={`Testimonial ${index + 1} quote`} rows={3} maxLength={3000} value={item.quote} onChange={(e) => updateTestimonialDraft(index, { quote: e.target.value })} placeholder="Approved customer feedback" className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900" />
                    <div className="grid grid-cols-2 gap-2">
                      <input aria-label="Author" maxLength={200} value={item.author} onChange={(e) => updateTestimonialDraft(index, { author: e.target.value })} placeholder="Author" className="min-w-0 rounded-lg border border-slate-300 p-2 text-xs text-slate-900" />
                      <input aria-label="Role or company" maxLength={200} value={item.role ?? ''} onChange={(e) => updateTestimonialDraft(index, { role: e.target.value })} placeholder="Role" className="min-w-0 rounded-lg border border-slate-300 p-2 text-xs text-slate-900" />
                      <input aria-label="Company" maxLength={200} value={item.company ?? ''} onChange={(e) => updateTestimonialDraft(index, { company: e.target.value })} placeholder="Company" className="min-w-0 rounded-lg border border-slate-300 p-2 text-xs text-slate-900" />
                      <select aria-label="Rating" value={item.rating ?? ''} onChange={(e) => updateTestimonialDraft(index, { rating: e.target.value ? Number(e.target.value) : undefined })} className="min-w-0 rounded-lg border border-slate-300 p-2 text-xs text-slate-900"><option value="">No rating</option>{[1,2,3,4,5].map((rating) => <option key={rating} value={rating}>{rating} / 5</option>)}</select>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={item.active !== false} onChange={(e) => updateTestimonialDraft(index, { active: e.target.checked })} /> Published on website</label>
                  </div>)}
                </section>
                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div><h3 className="font-bold text-slate-700 uppercase">Clients & Partners</h3><p className="text-[11px] text-slate-500">Manage approved client names and optional public logo links.</p></div>
                    <button type="button" onClick={() => setClientsDraft((items) => [...items, { id: `client-${Date.now()}`, name: '', active: true }])} disabled={clientsDraft.length >= 100} className="shrink-0 rounded-lg bg-slate-900 px-3 py-2 text-[11px] font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">Add client</button>
                  </div>
                  {clientsDraft.length === 0 && <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">No clients or partners added yet.</p>}
                  {clientsDraft.map((item, index) => <div key={item.id || index} className="space-y-2 rounded-xl border border-slate-200 p-3">
                    <div className="flex items-center justify-between"><span className="text-[11px] font-bold text-slate-500">CLIENT {index + 1}</span><button type="button" onClick={() => setClientsDraft((items) => items.filter((_, itemIndex) => itemIndex !== index))} className="text-[11px] font-semibold text-rose-600">Remove</button></div>
                    <input aria-label={`Client ${index + 1} name`} maxLength={200} value={item.name} onChange={(e) => updateClientDraft(index, { name: e.target.value })} placeholder="Client or partner name" className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900" />
                    <input aria-label="Logo URL" maxLength={2048} value={item.logoUrl ?? ''} onChange={(e) => updateClientDraft(index, { logoUrl: e.target.value })} placeholder="Public logo URL (optional)" className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900" />
                    <input aria-label="Website URL" maxLength={2048} value={item.websiteUrl ?? ''} onChange={(e) => updateClientDraft(index, { websiteUrl: e.target.value })} placeholder="Website URL (optional)" className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900" />
                    <label className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={item.active !== false} onChange={(e) => updateClientDraft(index, { active: e.target.checked })} /> Published on website</label>
                  </div>)}
                </section>
              </div>
              {contentValidationError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{contentValidationError}</p>}

              <div className="pt-2">
                <button
                  type="submit"
                  className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-6 py-2.5 rounded-xl text-xs shadow-md transition-all cursor-pointer"
                >
                  Save Website Content Changes
                </button>
              </div>
            </form>
          </div>

          {/* Offers & Discounts CMS */}
          <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Tag className="w-5 h-5 text-amber-600" />
                  <span>Offers, Coupons & Discounts</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure promo codes and percentage discounts applied during quotation estimation.
                </p>
              </div>
              <button
                onClick={() => {
                  setOfferValidTill(getDefaultOfferExpiryDate());
                  setOfferValidationError('');
                  setShowOfferModal(true);
                }}
                disabled={offers.length >= 100}
                title={offers.length >= 100 ? 'Maximum 100 offers reached' : undefined}
                className="bg-amber-600 hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-xs px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>Create New Offer</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {offers.map((off) => (
                <div
                  key={off.id}
                  className={`p-4 rounded-2xl border transition-all ${
                    off.active ? 'bg-amber-50/50 border-amber-300' : 'bg-slate-50 border-slate-200 opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-black text-sm bg-amber-600 text-white px-2 py-0.5 rounded-lg">
                      {off.code}
                    </span>
                    <button
                      onClick={() => toggleOffer(off.id)}
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full cursor-pointer ${
                        off.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {off.active ? 'Active' : 'Disabled'}
                    </button>
                  </div>

                  <h3 className="font-bold text-xs text-slate-900 mt-2">{off.title}</h3>
                  <div className="text-base font-black text-amber-900 mt-0.5">
                    {off.discountPercentage}% OFF
                    {off.maxDiscount && (
                      <span className="text-xs font-normal text-slate-500 ml-1">
                        (Up to {formatINR(off.maxDiscount)})
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1">{off.description}</p>
                  <div className="mt-3 pt-2 border-t border-amber-200/60 flex items-center justify-between text-[10px] text-slate-500">
                    <span>Valid till: {off.validUntil}</span>
                    <button
                      onClick={() => deleteOffer(off.id)}
                      className="text-rose-600 font-bold hover:underline cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: BOOKINGS & VENDOR ASSIGNMENT */}
      {cmsLoaded && activeTab === 'info_pages' && (
        <section className="mt-6 space-y-5 rounded-2xl border border-blue-200 bg-white p-4 shadow-sm sm:p-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">Main Website Pages</p>
            <h2 className="mt-1 text-xl font-black text-slate-900">Website Pages & Sections Editor</h2>
            <p className="mt-1 max-w-3xl text-sm text-slate-600">Home, About, Services, every main service category, Property, Contact and homepage sections can be updated here. Edit headings, introductions, page images, extra copy and image cards. Save publishes the changes through the website CMS.</p>
          </div>
          <div className="grid gap-5 lg:grid-cols-[minmax(12rem,0.7fr)_minmax(0,2fr)]">
            <aside className="space-y-3 rounded-xl bg-slate-50 p-3">
              <label className="block space-y-1">
                <span className="text-xs font-bold text-slate-600">Choose website page / section</span>
                <select value={selectedManagedPage} onChange={(e) => { setSelectedManagedPage(e.target.value as ManagedSitePageKey); setManagedPageSaved(false); }} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900">
                  {['Main pages', 'Service categories', 'Other sections'].map((group) => <optgroup key={group} label={group}>
                    {SITE_PAGE_EDITOR_OPTIONS.filter((option) => option.group === group).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </optgroup>)}
                </select>
              </label>
              <p className="text-xs leading-5 text-slate-500">Blank optional image URLs keep the existing design visual. Existing service cards, property-category cards, gallery, logos and testimonials stay in their dedicated editors below.</p>
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">Company registration, tax identifiers, official contact details, live listings, prices and booking/payment rules remain controlled by their protected records—not by this copy editor.</div>
              <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs leading-5 text-slate-600">{selectedManagedPage === 'how-it-works' || selectedManagedPage === 'why-choose-us' ? 'For these sections, adding the first content card replaces the built-in steps/proof cards. Remove all custom cards to restore the original defaults. Unchecked cards are hidden.' : 'Use the content cards to add page sections with a heading, description and optional image. Unchecked cards stay hidden on the public page.'}</div>
              <div role="status" aria-live="polite" className={`rounded-lg border p-3 text-xs font-semibold ${
                cmsSaveStatus === 'error' ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : cmsSaveStatus === 'saving' ? 'border-blue-200 bg-blue-50 text-blue-800'
                    : cmsSaveStatus === 'saved' && managedPageSaved ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 bg-white text-slate-600'
              }`}>
                {cmsSaveStatus === 'error' ? 'CMS save failed. Your changes are not confirmed as saved.'
                  : cmsSaveStatus === 'saving' ? 'Saving website pages…'
                    : cmsSaveStatus === 'saved' && managedPageSaved ? 'All page changes saved to the shared CMS.'
                      : managedPageSaved ? 'Changes submitted. Waiting for CMS confirmation…'
                        : 'Unsaved edits'}
                {cmsSaveStatus === 'error' && <button type="button" onClick={retryCmsSave} className="ml-2 underline">Retry save</button>}
              </div>
            </aside>
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1"><span className="text-xs font-bold text-slate-600">Eyebrow / small heading</span><input maxLength={120} value={managedPageDrafts[selectedManagedPage].eyebrow} onChange={(e) => { setManagedPageSaved(false); setManagedPageDrafts((drafts) => ({ ...drafts, [selectedManagedPage]: { ...drafts[selectedManagedPage], eyebrow: e.target.value } })); }} className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900" /></label>
                <label className="block space-y-1"><span className="text-xs font-bold text-slate-600">Page title / main heading</span><input maxLength={200} value={managedPageDrafts[selectedManagedPage].title} onChange={(e) => { setManagedPageSaved(false); setManagedPageDrafts((drafts) => ({ ...drafts, [selectedManagedPage]: { ...drafts[selectedManagedPage], title: e.target.value } })); }} className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900" /></label>
              </div>
              <label className="block space-y-1"><span className="text-xs font-bold text-slate-600">Page introduction / description</span><textarea rows={3} maxLength={4000} value={managedPageDrafts[selectedManagedPage].introduction} onChange={(e) => { setManagedPageSaved(false); setManagedPageDrafts((drafts) => ({ ...drafts, [selectedManagedPage]: { ...drafts[selectedManagedPage], introduction: e.target.value } })); }} className="w-full rounded-lg border border-slate-300 p-3 text-sm text-slate-900" /></label>
              <label className="block space-y-1"><span className="text-xs font-bold text-slate-600">Main page image URL (public HTTPS)</span><input type="url" maxLength={2048} value={managedPageDrafts[selectedManagedPage].heroImageUrl} onChange={(e) => { setManagedPageSaved(false); setManagedPageDrafts((drafts) => ({ ...drafts, [selectedManagedPage]: { ...drafts[selectedManagedPage], heroImageUrl: e.target.value } })); }} placeholder="https://…" className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900" /></label>
              <InfoPageHeroPreview imageUrl={managedPageDrafts[selectedManagedPage].heroImageUrl} title={managedPageDrafts[selectedManagedPage].title} />
              <label className="block space-y-1"><span className="text-xs font-bold text-slate-600">Additional page content</span><textarea rows={8} maxLength={30000} value={managedPageDrafts[selectedManagedPage].contentText} onChange={(e) => { setManagedPageSaved(false); setManagedPageDrafts((drafts) => ({ ...drafts, [selectedManagedPage]: { ...drafts[selectedManagedPage], contentText: e.target.value } })); }} className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs leading-6 text-slate-900" placeholder="## Section heading\nWrite a paragraph. Separate paragraphs with a blank line.\n- Add bullet points with a leading hyphen." /><span className="text-[11px] text-slate-500">Blank line = new paragraph. Start a heading with ##. Lines starting with - display as bullets. {managedPageDrafts[selectedManagedPage].contentText.length.toLocaleString()} / 30,000 characters.</span></label>
              <section className="space-y-3 rounded-xl border border-slate-200 p-4" aria-label="Additional page content cards">
                <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-bold text-slate-900">{selectedManagedPage === 'how-it-works' ? 'Edit workflow steps' : selectedManagedPage === 'why-choose-us' ? 'Edit Why Choose Us cards' : 'Additional content cards & images'}</h3><p className="text-xs text-slate-500">{selectedManagedPage === 'how-it-works' || selectedManagedPage === 'why-choose-us' ? 'These cards replace the built-in section cards while at least one custom card exists. Use Move up / Move down to set their display order. Maximum 30.' : 'Add page sections with a separate image, heading and description. Maximum 30 cards per page.'}</p></div>
                  <button type="button" disabled={managedPageDrafts[selectedManagedPage].blocks.length >= 30} onClick={() => { setManagedPageSaved(false); setManagedPageDrafts((drafts) => ({ ...drafts, [selectedManagedPage]: { ...drafts[selectedManagedPage], blocks: [...drafts[selectedManagedPage].blocks, { id: 'site-page-block-' + Date.now() + '-' + drafts[selectedManagedPage].blocks.length, title: '', body: '', imageUrl: '', imageAlt: '', active: true }] } })); }} className="min-h-10 rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">+ Add content card</button>
                </div>
                {managedPageDrafts[selectedManagedPage].blocks.map((block, index) => (
                  <article key={block.id} className="space-y-2 rounded-lg border border-slate-100 bg-slate-50 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-bold text-slate-600">Content card {index + 1}</span><div className="flex items-center gap-3"><button type="button" disabled={index === 0} aria-label={`Move content card ${index + 1} up`} onClick={() => { setManagedPageSaved(false); setManagedPageDrafts((drafts) => ({ ...drafts, [selectedManagedPage]: { ...drafts[selectedManagedPage], blocks: drafts[selectedManagedPage].blocks.map((item, itemIndex, items) => itemIndex === index ? items[index - 1] : itemIndex === index - 1 ? items[index] : item) } })); }} className="text-xs font-semibold text-blue-700 disabled:cursor-not-allowed disabled:opacity-40">Move up</button><button type="button" disabled={index === managedPageDrafts[selectedManagedPage].blocks.length - 1} aria-label={`Move content card ${index + 1} down`} onClick={() => { setManagedPageSaved(false); setManagedPageDrafts((drafts) => ({ ...drafts, [selectedManagedPage]: { ...drafts[selectedManagedPage], blocks: drafts[selectedManagedPage].blocks.map((item, itemIndex, items) => itemIndex === index ? items[index + 1] : itemIndex === index + 1 ? items[index] : item) } })); }} className="text-xs font-semibold text-blue-700 disabled:cursor-not-allowed disabled:opacity-40">Move down</button><button type="button" onClick={() => { setManagedPageSaved(false); setManagedPageDrafts((drafts) => ({ ...drafts, [selectedManagedPage]: { ...drafts[selectedManagedPage], blocks: drafts[selectedManagedPage].blocks.filter((item) => item.id !== block.id) } })); }} className="text-xs font-semibold text-rose-700">Remove</button></div></div>
                    <input aria-label={`Content card ${index + 1} heading`} maxLength={200} value={block.title} onChange={(e) => { const value = e.target.value; setManagedPageSaved(false); setManagedPageDrafts((drafts) => ({ ...drafts, [selectedManagedPage]: { ...drafts[selectedManagedPage], blocks: drafts[selectedManagedPage].blocks.map((item) => item.id === block.id ? { ...item, title: value } : item) } })); }} className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900" placeholder="Card heading" />
                    <textarea aria-label={`Content card ${index + 1} description`} rows={3} maxLength={4000} value={block.body} onChange={(e) => { const value = e.target.value; setManagedPageSaved(false); setManagedPageDrafts((drafts) => ({ ...drafts, [selectedManagedPage]: { ...drafts[selectedManagedPage], blocks: drafts[selectedManagedPage].blocks.map((item) => item.id === block.id ? { ...item, body: value } : item) } })); }} className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900" placeholder="Card description" />
                    <input aria-label={`Content card ${index + 1} image URL`} type="url" maxLength={2048} value={block.imageUrl} onChange={(e) => { const value = e.target.value; setManagedPageSaved(false); setManagedPageDrafts((drafts) => ({ ...drafts, [selectedManagedPage]: { ...drafts[selectedManagedPage], blocks: drafts[selectedManagedPage].blocks.map((item) => item.id === block.id ? { ...item, imageUrl: value } : item) } })); }} className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900" placeholder="Public HTTPS image URL (optional)" />
                    <input aria-label={`Content card ${index + 1} image alt text`} maxLength={300} value={block.imageAlt} onChange={(e) => { const value = e.target.value; setManagedPageSaved(false); setManagedPageDrafts((drafts) => ({ ...drafts, [selectedManagedPage]: { ...drafts[selectedManagedPage], blocks: drafts[selectedManagedPage].blocks.map((item) => item.id === block.id ? { ...item, imageAlt: value } : item) } })); }} className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900" placeholder="Image alt text for accessibility" />
                    <label className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={block.active !== false} onChange={(e) => { const value = e.target.checked; setManagedPageSaved(false); setManagedPageDrafts((drafts) => ({ ...drafts, [selectedManagedPage]: { ...drafts[selectedManagedPage], blocks: drafts[selectedManagedPage].blocks.map((item) => item.id === block.id ? { ...item, active: value } : item) } })); }} /> Show this card on the public page</label>
                    {getCredentialFreeHttpsImageUrl(block.imageUrl) && <img src={getCredentialFreeHttpsImageUrl(block.imageUrl)} alt={block.imageAlt || block.title || 'Content card preview'} loading="lazy" className="max-h-36 w-full rounded-lg object-cover" />}
                  </article>
                ))}
                {managedPageDrafts[selectedManagedPage].blocks.length === 0 && <p className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">No extra content cards. Add a card to publish a new section on this page.</p>}
              </section>
              <SitePageDraftPreview draft={managedPageDrafts[selectedManagedPage]} />
              {managedPageValidationError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{managedPageValidationError}</p>}
              <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
                <button type="button" disabled={cmsSaveStatus === 'saving'} onClick={() => {
                  const pages = managedPageDrafts;
                  const hasUnsafeImage = Object.values(pages).some((page) => [
                    page.heroImageUrl,
                    ...page.blocks.map((block) => block.imageUrl),
                  ].some((url) => url.trim() && !getCredentialFreeHttpsImageUrl(url)));
                  const hasInvalidBlockCount = Object.values(pages).some((page) => page.blocks.length > 30);
                  const hasDuplicateBlockIds = Object.values(pages).some((page) => new Set(page.blocks.map((block) => block.id)).size !== page.blocks.length);
                  if (hasUnsafeImage || hasInvalidBlockCount || hasDuplicateBlockIds) {
                    setManagedPageValidationError(hasUnsafeImage
                      ? 'Every page and content-card image must use a valid public HTTPS URL without embedded credentials.'
                      : hasInvalidBlockCount
                        ? 'Each page can contain up to 30 additional content cards.'
                        : 'Each content card must have a unique ID. Remove and recreate the duplicate card.');
                    setManagedPageSaved(false);
                    return;
                  }
                  setManagedPageValidationError('');
                  updateSiteContent({ managedPages: pages, heroTagline: pages.home.eyebrow, heroHeadline: pages.home.title, heroSubheadline: pages.home.introduction, aboutHeadline: pages.about.title, aboutDescription: pages.about.introduction, propertyPageHeadline: pages.property.title, propertyPageIntroduction: pages.property.introduction });
                  setManagedPageSaved(true);
                }} className="min-h-11 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-50">Save Main Website Pages</button>
                <span className="text-xs text-slate-500">Public pages update after the CMS confirms the save. Official company details and transactional records are not edited here.</span>
              </div>
            </div>
          </div>
        </section>
      )}
      {cmsLoaded && activeTab === 'info_pages' && (
        <section className="mt-6 space-y-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">Website Content Studio</p>
            <h2 className="mt-1 text-xl font-black text-slate-900">Information Pages Manager</h2>
            <p className="mt-1 max-w-3xl text-sm text-slate-600">FAQs, Blog & Guides, Subscription Plans and all policy pages can be updated here. Changes save to the website CMS and appear on the matching public page.</p>
          </div>
          <div className="grid gap-4 lg:grid-cols-[minmax(12rem,0.7fr)_minmax(0,2fr)]">
            <aside className="space-y-2 rounded-xl bg-slate-50 p-3">
              <p className="text-xs font-bold text-slate-600">Choose a page to edit</p>
              <div role="tablist" aria-label="Website pages to edit" className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1">
                {([
                  ['faq', 'FAQs'],
                  ['blog', 'Blog & Guides'],
                  ['subscription-plans', 'Subscription Plans'],
                  ['terms', 'Terms & Conditions'],
                  ['privacy', 'Privacy Policy'],
                  ['partner-agreement', 'Partner Agreement'],
                  ['disclaimers', 'Disclaimers'],
                ] as Array<[InfoPageKey, string]>).map(([pageKey, label]) => (
                  <button
                    key={pageKey}
                    type="button"
                    role="tab"
                    aria-selected={selectedInfoPage === pageKey}
                    onClick={() => { setSelectedInfoPage(pageKey); setInfoPageSaved(false); }}
                    className={`kk-admin-nav-tab min-h-10 w-full rounded-lg border px-3 py-2 text-left text-xs font-bold transition-all ${selectedInfoPage === pageKey ? 'border-rose-600 bg-rose-600 text-white shadow-md' : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="text-xs leading-5 text-slate-500">Edit the selected page heading, introduction, hero image and content. Subscription plans have individual fields and a separate public visibility toggle. Changes remain in the CMS until saved.</p>
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">Review legal policy text with a qualified professional before saving; saving updates the public page. Subscription prices and commitments require separate approval.</div>
            </aside>
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1"><span className="text-xs font-bold text-slate-600">Eyebrow / small heading</span><input maxLength={120} value={infoPageDrafts[selectedInfoPage].eyebrow} onChange={(e) => { setInfoPageSaved(false); setInfoPageDrafts((drafts) => ({ ...drafts, [selectedInfoPage]: { ...drafts[selectedInfoPage], eyebrow: e.target.value } })); }} className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900" /></label>
                <label className="block space-y-1"><span className="text-xs font-bold text-slate-600">Page title</span><input maxLength={200} value={infoPageDrafts[selectedInfoPage].title} onChange={(e) => { setInfoPageSaved(false); setInfoPageDrafts((drafts) => ({ ...drafts, [selectedInfoPage]: { ...drafts[selectedInfoPage], title: e.target.value } })); }} className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900" /></label>
              </div>
              <label className="block space-y-1"><span className="text-xs font-bold text-slate-600">Page introduction</span><textarea rows={3} maxLength={4000} value={infoPageDrafts[selectedInfoPage].introduction} onChange={(e) => { setInfoPageSaved(false); setInfoPageDrafts((drafts) => ({ ...drafts, [selectedInfoPage]: { ...drafts[selectedInfoPage], introduction: e.target.value } })); }} className="w-full rounded-lg border border-slate-300 p-3 text-sm text-slate-900" /></label>
              <label className="block space-y-1"><span className="text-xs font-bold text-slate-600">Hero image URL (public HTTPS)</span><input type="url" maxLength={2048} value={infoPageDrafts[selectedInfoPage].heroImageUrl} onChange={(e) => { setInfoPageSaved(false); setInfoPageDrafts((drafts) => ({ ...drafts, [selectedInfoPage]: { ...drafts[selectedInfoPage], heroImageUrl: e.target.value } })); }} className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900" placeholder="https://…" /><span className="text-xs text-slate-500">Paste a direct public HTTPS image URL.</span></label>
              <InfoPageHeroPreview imageUrl={infoPageDrafts[selectedInfoPage].heroImageUrl} title={infoPageDrafts[selectedInfoPage].title} />
              {selectedInfoPage === 'faq' && (
                <section className="space-y-3 rounded-xl border border-slate-200 p-4" aria-label="FAQ entry editor">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div><h3 className="font-bold text-slate-900">FAQ entries</h3><p className="text-xs text-slate-500">Add, edit or remove individual questions and answers.</p></div>
                    <button type="button" onClick={() => { setInfoPageSaved(false); setInfoPageDrafts((drafts) => ({ ...drafts, faq: { ...drafts.faq, faqItems: [...(drafts.faq.faqItems ?? []), { question: '', answer: '' }] } })); }} className="min-h-10 rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white">+ Add FAQ</button>
                  </div>
                  {(infoPageDrafts.faq.faqItems ?? []).map((item, index) => (
                    <article key={index} className="space-y-2 rounded-lg border border-slate-100 bg-slate-50 p-3">
                      <div className="flex items-center justify-between gap-2"><span className="text-xs font-bold text-slate-600">Question {index + 1}</span><button type="button" onClick={() => { setInfoPageSaved(false); setInfoPageDrafts((drafts) => ({ ...drafts, faq: { ...drafts.faq, faqItems: (drafts.faq.faqItems ?? []).filter((_, itemIndex) => itemIndex !== index) } })); }} className="text-xs font-semibold text-rose-700">Remove</button></div>
                      <input aria-label={`FAQ question ${index + 1}`} maxLength={300} value={item.question} onChange={(e) => { setInfoPageSaved(false); setInfoPageDrafts((drafts) => ({ ...drafts, faq: { ...drafts.faq, faqItems: (drafts.faq.faqItems ?? []).map((entry, itemIndex) => itemIndex === index ? { ...entry, question: e.target.value } : entry) } })); }} className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900" placeholder="Enter question" />
                      <textarea aria-label={`FAQ answer ${index + 1}`} rows={3} maxLength={3000} value={item.answer} onChange={(e) => { setInfoPageSaved(false); setInfoPageDrafts((drafts) => ({ ...drafts, faq: { ...drafts.faq, faqItems: (drafts.faq.faqItems ?? []).map((entry, itemIndex) => itemIndex === index ? { ...entry, answer: e.target.value } : entry) } })); }} className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900" placeholder="Enter answer" />
                    </article>
                  ))}
                  {(infoPageDrafts.faq.faqItems ?? []).length === 0 && <p className="text-xs text-slate-500">No FAQ entries yet. Use Add FAQ to create the first one.</p>}
                </section>
              )}
              {selectedInfoPage === 'blog' && (
                <section className="space-y-3 rounded-xl border border-slate-200 p-4" aria-label="Blog article editor">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div><h3 className="font-bold text-slate-900">Blog & Guides articles</h3><p className="text-xs text-slate-500">Manage each article, image and full article text separately.</p></div>
                    <button type="button" onClick={() => { setInfoPageSaved(false); setInfoPageDrafts((drafts) => ({ ...drafts, blog: { ...drafts.blog, blogPosts: [...(drafts.blog.blogPosts ?? []), { category: 'Project Planning', readTime: '3 min read', title: '', summary: '', imageUrl: '', content: '' }] } })); }} className="min-h-10 rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white">+ Add article</button>
                  </div>
                  {(infoPageDrafts.blog.blogPosts ?? []).map((post, index) => (
                    <article key={index} className="space-y-2 rounded-lg border border-slate-100 bg-slate-50 p-3">
                      <div className="flex items-center justify-between gap-2"><span className="text-xs font-bold text-slate-600">Article {index + 1}</span><button type="button" onClick={() => { setInfoPageSaved(false); setInfoPageDrafts((drafts) => ({ ...drafts, blog: { ...drafts.blog, blogPosts: (drafts.blog.blogPosts ?? []).filter((_, itemIndex) => itemIndex !== index) } })); }} className="text-xs font-semibold text-rose-700">Remove</button></div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <input aria-label={`Article ${index + 1} title`} maxLength={200} value={post.title} onChange={(e) => { setInfoPageSaved(false); setInfoPageDrafts((drafts) => ({ ...drafts, blog: { ...drafts.blog, blogPosts: (drafts.blog.blogPosts ?? []).map((entry, itemIndex) => itemIndex === index ? { ...entry, title: e.target.value } : entry) } })); }} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900" placeholder="Article title" />
                        <input aria-label={`Article ${index + 1} category`} maxLength={80} value={post.category} onChange={(e) => { setInfoPageSaved(false); setInfoPageDrafts((drafts) => ({ ...drafts, blog: { ...drafts.blog, blogPosts: (drafts.blog.blogPosts ?? []).map((entry, itemIndex) => itemIndex === index ? { ...entry, category: e.target.value } : entry) } })); }} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900" placeholder="Category" />
                        <input aria-label={`Article ${index + 1} reading time`} maxLength={40} value={post.readTime} onChange={(e) => { setInfoPageSaved(false); setInfoPageDrafts((drafts) => ({ ...drafts, blog: { ...drafts.blog, blogPosts: (drafts.blog.blogPosts ?? []).map((entry, itemIndex) => itemIndex === index ? { ...entry, readTime: e.target.value } : entry) } })); }} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900" placeholder="Reading time" />
                        <input aria-label={`Article ${index + 1} image URL`} type="url" maxLength={2048} value={post.imageUrl} onChange={(e) => { setInfoPageSaved(false); setInfoPageDrafts((drafts) => ({ ...drafts, blog: { ...drafts.blog, blogPosts: (drafts.blog.blogPosts ?? []).map((entry, itemIndex) => itemIndex === index ? { ...entry, imageUrl: e.target.value } : entry) } })); }} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900" placeholder="Public HTTPS image URL" />
                      </div>
                      <textarea aria-label={`Article ${index + 1} summary`} rows={2} maxLength={1000} value={post.summary} onChange={(e) => { setInfoPageSaved(false); setInfoPageDrafts((drafts) => ({ ...drafts, blog: { ...drafts.blog, blogPosts: (drafts.blog.blogPosts ?? []).map((entry, itemIndex) => itemIndex === index ? { ...entry, summary: e.target.value } : entry) } })); }} className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900" placeholder="Short summary" />
                      <textarea aria-label={`Article ${index + 1} content`} rows={6} maxLength={12000} value={post.content} onChange={(e) => { setInfoPageSaved(false); setInfoPageDrafts((drafts) => ({ ...drafts, blog: { ...drafts.blog, blogPosts: (drafts.blog.blogPosts ?? []).map((entry, itemIndex) => itemIndex === index ? { ...entry, content: e.target.value } : entry) } })); }} className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm leading-6 text-slate-900" placeholder="Full article content. Separate paragraphs with blank lines." />
                    </article>
                  ))}
                  {(infoPageDrafts.blog.blogPosts ?? []).length === 0 && <p className="text-xs text-slate-500">No articles yet. Use Add article to create one.</p>}
                </section>
              )}
              {selectedInfoPage === 'subscription-plans' && (
                <section className="space-y-3 rounded-xl border border-slate-200 p-4" aria-label="Subscription plan editor">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-slate-900">Individual subscription plans</h3>
                      <p className="text-xs text-slate-500">Edit each plan and its service areas separately. New plans start as drafts. Price and billing terms are intentionally not editable here.</p>
                    </div>
                    <button type="button" disabled={(infoPageDrafts['subscription-plans'].subscriptionPlans ?? []).length >= 20} onClick={() => {
                      setInfoPageSaved(false);
                      setInfoPageDrafts((drafts) => ({
                        ...drafts,
                        'subscription-plans': {
                          ...drafts['subscription-plans'],
                          subscriptionPlans: [
                            ...(drafts['subscription-plans'].subscriptionPlans ?? []),
                            { id: 'subscription-plan-' + Date.now() + '-' + (drafts['subscription-plans'].subscriptionPlans ?? []).length, name: '', audience: '', description: '', examples: [], active: false },
                          ],
                        },
                      }));
                    }} className="min-h-10 rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">+ Add plan</button>
                  </div>
                  {(infoPageDrafts['subscription-plans'].subscriptionPlans ?? []).map((plan, index) => (
                    <article key={plan.id} className="space-y-3 rounded-lg border border-slate-100 bg-slate-50 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-600">Plan {index + 1}</span>
                        <div className="flex items-center gap-3">
                          <span className={plan.active === false ? 'text-xs font-semibold text-amber-700' : 'text-xs font-semibold text-emerald-700'}>{plan.active === false ? 'Draft / hidden' : 'Published'}</span>
                          <button type="button" onClick={() => {
                            setInfoPageSaved(false);
                            setInfoPageDrafts((drafts) => ({
                              ...drafts,
                              'subscription-plans': {
                                ...drafts['subscription-plans'],
                                subscriptionPlans: (drafts['subscription-plans'].subscriptionPlans ?? []).filter((entry) => entry.id !== plan.id),
                              },
                            }));
                          }} className="text-xs font-semibold text-rose-700">Remove</button>
                        </div>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <label className="block space-y-1">
                          <span className="text-xs font-semibold text-slate-600">Plan name</span>
                          <input aria-label={`Subscription plan ${index + 1} name`} maxLength={120} value={plan.name} onChange={(e) => {
                            setInfoPageSaved(false);
                            setInfoPageDrafts((drafts) => ({ ...drafts, 'subscription-plans': { ...drafts['subscription-plans'], subscriptionPlans: (drafts['subscription-plans'].subscriptionPlans ?? []).map((entry) => entry.id === plan.id ? { ...entry, name: e.target.value } : entry) } }));
                          }} className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900" placeholder="e.g. Home Care" />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-xs font-semibold text-slate-600">Intended audience</span>
                          <input aria-label={`Subscription plan ${index + 1} audience`} maxLength={200} value={plan.audience} onChange={(e) => {
                            setInfoPageSaved(false);
                            setInfoPageDrafts((drafts) => ({ ...drafts, 'subscription-plans': { ...drafts['subscription-plans'], subscriptionPlans: (drafts['subscription-plans'].subscriptionPlans ?? []).map((entry) => entry.id === plan.id ? { ...entry, audience: e.target.value } : entry) } }));
                          }} className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900" placeholder="Residential / commercial / industrial" />
                        </label>
                      </div>
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold text-slate-600">Plan description</span>
                        <textarea aria-label={`Subscription plan ${index + 1} description`} rows={3} maxLength={1500} value={plan.description} onChange={(e) => {
                          setInfoPageSaved(false);
                          setInfoPageDrafts((drafts) => ({ ...drafts, 'subscription-plans': { ...drafts['subscription-plans'], subscriptionPlans: (drafts['subscription-plans'].subscriptionPlans ?? []).map((entry) => entry.id === plan.id ? { ...entry, description: e.target.value } : entry) } }));
                        }} className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900" placeholder="Describe the proposed service programme." />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold text-slate-600">Possible service areas (one per line, up to 20)</span>
                        <textarea aria-label={`Subscription plan ${index + 1} service areas`} rows={4} maxLength={10000} value={plan.examples.join('\n')} onChange={(e) => {
                          setInfoPageSaved(false);
                          const examples = e.target.value.split(/\r?\n/).map((entry) => entry.trim()).filter(Boolean).slice(0, 20);
                          setInfoPageDrafts((drafts) => ({ ...drafts, 'subscription-plans': { ...drafts['subscription-plans'], subscriptionPlans: (drafts['subscription-plans'].subscriptionPlans ?? []).map((entry) => entry.id === plan.id ? { ...entry, examples } : entry) } }));
                        }} className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900" placeholder="One service area per line" />
                      </label>
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                        <input type="checkbox" checked={plan.active !== false} onChange={(e) => {
                          setInfoPageSaved(false);
                          setInfoPageDrafts((drafts) => ({ ...drafts, 'subscription-plans': { ...drafts['subscription-plans'], subscriptionPlans: (drafts['subscription-plans'].subscriptionPlans ?? []).map((entry) => entry.id === plan.id ? { ...entry, active: e.target.checked } : entry) } }));
                        }} />
                        Display this plan on the public Subscription Plans page
                      </label>
                    </article>
                  ))}
                  {(infoPageDrafts['subscription-plans'].subscriptionPlans ?? []).length === 0 && <p className="text-xs text-slate-500">No plans configured. Add a plan to create the first draft.</p>}
                </section>
              )}
              <label className="block space-y-1"><span className="text-xs font-bold text-slate-600">{selectedInfoPage === 'subscription-plans' ? 'Proposal information and checklist' : 'Full page content'}</span><textarea rows={18} maxLength={30000} value={infoPageDrafts[selectedInfoPage].contentText} onChange={(e) => { setInfoPageSaved(false); setInfoPageDrafts((drafts) => ({ ...drafts, [selectedInfoPage]: { ...drafts[selectedInfoPage], contentText: e.target.value } })); }} className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs leading-6 text-slate-900" /><span className="text-[11px] text-slate-500">Blank line = new paragraph. Start a heading with ##. Lines starting with - display as bullet points. {infoPageDrafts[selectedInfoPage].contentText.length.toLocaleString()} / 30,000 characters.</span></label>\n              <InfoPageDraftPreview page={selectedInfoPage} draft={infoPageDrafts[selectedInfoPage]} />
              <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
                <button type="button" onClick={() => { updateSiteContent({ infoPages: infoPageDrafts }); setInfoPageSaved(true); }} className="min-h-11 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-rose-700">Save all page changes</button>
                {infoPageSaved && <p role="status" className="text-sm font-semibold text-emerald-700">{cmsSaveStatus === 'saved' ? 'All page changes saved.' : cmsSaveStatus === 'error' ? (cmsSaveError || 'CMS save failed. Please retry.') : cmsSaveStatus === 'saving' ? 'Saving page changes…' : 'Changes queued for CMS save.'}</p>}
                <p className="text-xs text-slate-500">Public page updates after the CMS confirms the save.</p>
              </div>
            </div>
          </div>
        </section>
      )}

      {activeTab === 'bookings' && (
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Project Bookings & Partner Assignment</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Assign jobs to KlickKar Partners, update milestones, and prepare official quotations.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500 font-bold">Filter:</span>
              <select
                value={bookingFilter}
                onChange={(e) => setBookingFilter(e.target.value)}
                className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-semibold focus:outline-none"
              >
                <option value="All">All Statuses</option>
                <option value="Requested">Requested</option>
                <option value="Under Review">Under Review</option>
                <option value="Quote Sent">Quote Sent</option>
                <option value="Accepted">Accepted</option>
                <option value="Scheduled">Scheduled</option>
                <option value="In Progress">In Progress</option>
                <option value="Awaiting Information">Awaiting Information</option>
                <option value="Completed">Completed</option>
                <option value="Cancelled">Cancelled</option>
                <option value="Rejected">Rejected</option>
              </select>
            </div>
          </div>

          <div className="space-y-4">
            {bookings
              .filter((b) => (bookingFilter === 'All' ? true : b.status === bookingFilter))
              .map((b) => (
                <div
                  key={b.id}
                  className="p-5 rounded-2xl border border-slate-200 hover:border-slate-300 transition-all bg-white shadow-xs space-y-4"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-xs bg-slate-100 text-slate-800 px-2.5 py-0.5 rounded border border-slate-200">
                          {b.bookingNumber}
                        </span>
                        <span className="text-xs font-bold text-blue-800 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200">
                          {b.status}
                        </span>
                        <span className="text-xs text-slate-400 font-medium">
                          Created: {b.createdAt}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-slate-900 mt-1">{b.serviceName}</h3>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Client: <span className="font-bold text-slate-800">{b.customerName}</span> ({b.customerPhone}) • {b.customerAddress}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => {
                          const quote = quotations.find((q) => q.bookingId === b.id);
                          if (quote) setSelectedQuotation(quote);
                        }}
                        className="bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-bold px-3 py-1.5 rounded-xl cursor-pointer"
                      >
                        Quotation
                      </button>

                      <button
                        onClick={async () => {
                          try {
                            const inv = await createInvoiceFromBookingOrQuote(b.id);
                            setSelectedInvoice(inv);
                          } catch (error) {
                            window.alert(error instanceof Error ? error.message : 'Invoice could not be created. Check booking details.');
                          }
                        }}
                        className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-3.5 py-1.5 rounded-xl cursor-pointer shadow-xs"
                      >
                        Generate GST Invoice
                      </button>
                    </div>
                  </div>

                  {b.siteVisitProposal && (
                    <section className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-xs font-bold uppercase tracking-wide text-blue-900">Partner Site Visit Proposal</h4>
                        <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${b.siteVisitProposal.status === 'confirmed' ? 'bg-emerald-100 text-emerald-800' : b.siteVisitProposal.status === 'declined' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}`}>
                          {b.siteVisitProposal.status}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-slate-800">
                        {formatDateIN(b.siteVisitProposal.visitDate)} · {b.siteVisitProposal.timeSlot.replace('-', '–')}
                      </p>
                      {b.siteVisitProposal.notes && <p className="text-xs text-slate-600">{b.siteVisitProposal.notes}</p>}
                      {b.siteVisitProposal.reviewNotes && <p className="text-[11px] text-slate-600">Admin note: {b.siteVisitProposal.reviewNotes}</p>}
                      {siteVisitReviewError && <p role="alert" className="text-xs text-rose-700">{siteVisitReviewError}</p>}
                      {b.siteVisitProposal.status === 'pending' && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          <button
                            type="button"
                            disabled={savingSiteVisitReviewId !== null}
                            onClick={() => void handleReviewSiteVisitProposal(b.id, 'confirmed')}
                            className="rounded-lg bg-emerald-700 px-3 py-2 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                          >
                            {savingSiteVisitReviewId === b.id ? 'Saving…' : 'Confirm Visit'}
                          </button>
                          <button
                            type="button"
                            disabled={savingSiteVisitReviewId !== null}
                            onClick={() => void handleReviewSiteVisitProposal(b.id, 'declined')}
                            className="rounded-lg border border-rose-300 bg-white px-3 py-2 text-[11px] font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                          >
                            Decline / Request New Time
                          </button>
                        </div>
                      )}
                    </section>
                  )}

                  {b.siteVisitPhotos && b.siteVisitPhotos.length > 0 && (
                    <section className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-xs font-bold uppercase tracking-wide text-emerald-900">Private Site Visit Evidence</h4>
                        <span className="text-[10px] font-semibold text-emerald-800">{b.siteVisitPhotos.length}/12 photos</span>
                      </div>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                        {b.siteVisitPhotos.map((photo) => (
                          <figure key={photo.id} className="overflow-hidden rounded-xl border border-emerald-100 bg-white">
                            <a href={'/api/workflows/bookings/' + encodeURIComponent(b.id) + '/site-visit-photos/' + encodeURIComponent(photo.id)} target="_blank" rel="noreferrer" className="block">
                              <img
                                src={'/api/workflows/bookings/' + encodeURIComponent(b.id) + '/site-visit-photos/' + encodeURIComponent(photo.id)}
                                alt={photo.caption || 'Site visit evidence'}
                                loading="lazy"
                                className="h-28 w-full bg-slate-100 object-cover"
                              />
                            </a>
                            {photo.caption && <figcaption className="p-2 text-[11px] text-slate-700">{photo.caption}</figcaption>}
                            <p className="px-2 pb-2 text-[10px] text-slate-400">{new Date(photo.uploadedAt).toLocaleString('en-IN')}</p>
                          </figure>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Partner Assignment Dropdown */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-slate-100 text-xs">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                        Assigned KlickKar Partner
                      </label>
                      <select
                        value={b.assignedProviderId || ''}
                        disabled={['Completed', 'Cancelled', 'Rejected'].includes(b.status)}
                        title={['Completed', 'Cancelled', 'Rejected'].includes(b.status)
                          ? 'Provider assignment is locked for closed bookings.'
                          : 'Assign or clear the provider for this booking.'}
                        onChange={async (e) => {
                          try { await assignProviderToBooking(b.id, e.target.value); }
                          catch (error) { window.alert(error instanceof Error ? error.message : 'Unable to assign provider.'); }
                        }}
                        className="w-full bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <option value="">Unassigned</option>
                        {!providers.some((provider) => provider.status !== 'Offline') && !providers.some((provider) => provider.id === b.assignedProviderId) && (
                          <option value="__no_active_providers" disabled>No available providers</option>
                        )}
                        {providers
                          .filter((provider) => provider.status !== 'Offline' || provider.id === b.assignedProviderId)
                          .map((p) => (
                            <option key={p.id} value={p.id} disabled={p.status === 'Offline'}>
                              {p.name} · {p.partnerType === 'field_sales' ? 'Field Sales' : p.partnerType === 'technician' ? 'Technician' : p.partnerType === 'vendor' ? 'Vendor' : 'Type not set'} ({p.status === 'Offline' ? 'offline · existing assignment' : p.specialization[0] || 'Service provider'})
                            </option>
                          ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                        Status & Lifecycle
                      </label>
                      <select
                        value={b.status}
                        onChange={async (e) => {
                          try { await updateBookingStatus(b.id, e.target.value as BookingStatus); }
                          catch (error) { window.alert(error instanceof Error ? error.message : 'Unable to update booking status.'); }
                        }}
                        className="w-full bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="Requested">Requested</option>
                        <option value="Under Review">Under Review</option>
                        <option value="Scheduled">Scheduled</option>
                        <option value="Quote Sent">Quote Sent</option>
                        <option value="Accepted">Accepted</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Awaiting Information">Awaiting Information</option>
                        <option value="Completed">Completed</option>
                        <option value="Cancelled">Cancelled</option>
                        <option value="Rejected">Rejected</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                        Estimated Scope Value
                      </label>
                      <div className="text-base font-black text-slate-900">
                        {formatINR(b.budgetEstimate || 0)}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* TAB 5: GST TAX INVOICES */}
      {activeTab === 'invoices' && (
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-lg font-bold text-slate-900">GST-Compliant Tax Invoices</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Official invoices with CGST/SGST/IGST breakdown, HSN/SAC codes, and instant PDF generation.
              </p>
            </div>
            <button
              onClick={() => setShowCreateInvoiceModal(true)}
              className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>Create New Tax Invoice</span>
            </button>
          </div>

          <div className="space-y-4">
            {invoices.map((inv) => (
              <div
                key={inv.id}
                className="p-5 rounded-2xl border border-slate-200 bg-white hover:border-slate-300 transition-all shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-xs bg-blue-50 text-blue-900 px-2.5 py-0.5 rounded border border-blue-200">
                      {inv.invoiceNumber}
                    </span>
                    <span className="text-xs text-slate-500">Date: {formatDateIN(inv.invoiceDate)}</span>
                    <span
                      className={`text-xs px-2.5 py-0.5 rounded-full font-bold border ${
                        inv.paymentStatus === 'Paid'
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                          : 'bg-rose-100 text-rose-800 border-rose-300'
                      }`}
                    >
                      {inv.paymentStatus}
                    </span>
                  </div>

                  <h3 className="font-bold text-sm text-slate-900 mt-1.5">
                    {inv.customerName} {inv.customerGstin && `(GSTIN: ${inv.customerGstin})`}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Taxable: {formatINR(inv.taxableAmount)} • Tax: {formatINR(inv.totalCgst + inv.totalSgst + inv.totalIgst)} • Supply: {inv.placeOfSupply}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Grand Total</div>
                    <div className="text-lg font-black text-blue-700 font-mono">
                      {formatINR(inv.grandTotal)}
                    </div>
                  </div>

                  <button
                    onClick={() => setSelectedInvoice(inv)}
                    className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs px-3.5 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <Eye className="w-4 h-4" />
                    <span>View / Print</span>
                  </button>

                  <button
                    onClick={async () => { const { exportInvoicePDF } = await import('../../utils/pdfGenerator'); exportInvoicePDF(inv); }}
                    className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs px-3 py-2 rounded-xl border border-slate-300 transition-all cursor-pointer flex items-center gap-1"
                    title="Download PDF"
                  >
                    <Download className="w-4 h-4 text-slate-600" />
                    <span>PDF</span>
                  </button>

                  {inv.paymentStatus !== 'Paid' && (
                    <span className="text-xs text-slate-500 px-2 py-2">
                      Record a successful payment in the Payments tab to update this invoice.
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 6: QUOTATIONS */}
      {activeTab === 'quotations' && (
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Itemized Commercial Quotations</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Detailed scope proposals with materials, labour, equipment breakdown, and customer acceptance tracking.
              </p>
            </div>
          </div>

          <div className="space-y-4">
            {quotations.map((q) => (
              <div
                key={q.id}
                className="p-5 rounded-2xl border border-slate-200 bg-white hover:border-slate-300 transition-all shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-xs bg-amber-50 text-amber-900 px-2.5 py-0.5 rounded border border-amber-200">
                      {q.quotationNumber}
                    </span>
                    <span className="text-xs text-slate-500">Date: {formatDateIN(q.date)}</span>
                    <span className="text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                      {q.status}
                    </span>
                  </div>
                  <h3 className="font-bold text-sm text-slate-900 mt-1.5">
                    {q.customerName} • {q.serviceCategory}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {q.items.length} line items • Valid until: {formatDateIN(q.validUntil)}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Estimated Total</div>
                    <div className="text-lg font-black text-slate-900 font-mono">
                      {formatINR(q.grandTotal)}
                    </div>
                  </div>

                  <button
                    onClick={() => setSelectedQuotation(q)}
                    className="bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs px-4 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <Eye className="w-4 h-4" />
                    <span>View Quotation</span>
                  </button>

                  <button
                    type="button"
                    disabled={q.status !== 'Approved'}
                    title={q.status !== 'Approved' ? 'Only approved quotations can be converted into invoices.' : 'Convert this approved quotation into a GST invoice.'}
                    onClick={() => {
                      setPendingInvoiceQuotationId(q.id);
                      setNewInvPlaceOfSupply('');
                      setShowCreateInvoiceModal(true);
                    }}
                    className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs px-3.5 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-1 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed disabled:hover:bg-slate-200"
                  >
                    <span>{q.status === 'Approved' ? 'Convert to Invoice' : 'Awaiting Approval'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 7: LEADS & TELEGRAM */}
      {activeTab === 'leads' && (
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Send className="w-5 h-5 text-sky-500" />
                <span>Captured Website, Telegram & AI Chat Leads</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Lead review, internal notes, qualification, and one-click booking conversion.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="search"
              maxLength={200}
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search name, phone, service or location..."
              aria-label="Search leads"
              className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
            <select
              value={leadSourceFilter}
              onChange={(event) => setLeadSourceFilter(event.target.value)}
              aria-label="Filter leads by enquiry type"
              className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs"
            >
              <option value="All">All enquiry types</option>
              <option value="Property For Sale">Property For Sale enquiries</option>
              <option value="Website Contact Form">Website Contact Form enquiries</option>
              <option value="AI Chat">AI Chat enquiries</option>
              <option value="Telegram">Telegram enquiries</option>
              <option value="Other">Other / legacy enquiries</option>
            </select>
            <select
              value={leadStatusFilter}
              onChange={(event) => setLeadStatusFilter(event.target.value)}
              aria-label="Filter leads by status"
              className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs"
            >
              {['All', 'New', 'Contacted', 'Qualified', 'Converted', 'Closed'].map((status) => (
                <option key={status} value={status}>{status === 'All' ? 'All statuses' : status}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] text-slate-500">{filteredLeads.length} of {leads.length} loaded enquiries match</p>
              <p className="text-[10px] text-slate-400">CSV exports all database enquiries matching the selected filters, including older pages.</p>
            </div>
            <button type="button" onClick={exportFilteredLeads} disabled={isExportingLeads} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
              <Download className="w-3.5 h-3.5" /> {isExportingLeads ? "Preparing CSV..." : "Export all matching CSV"}
            </button>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Leads List */}
            <div className="lg:col-span-1 space-y-3">
              {filteredLeads.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-xs text-slate-500">
                  {leads.length === 0 ? 'No leads have been captured yet.' : 'No leads match this search and status filter.'}
                </div>
              ) : filteredLeads.map((l) => (
                <div
                  key={l.id}
                  className={`p-4 rounded-xl border text-xs transition-all ${
                    activeLeadForReply?.id === l.id
                      ? 'bg-sky-50/70 border-sky-400 shadow-xs'
                      : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-bold text-slate-900">
                    <button
                      type="button"
                      onClick={() => {
                        activeLeadForReplyIdRef.current = l.id;
                        setActiveLeadForReply(l);
                        setReplyText('');
                        setPropertyNoteError('');
                        setLeadConversionMessage('');
                      }}
                      aria-pressed={activeLeadForReply?.id === l.id}
                      aria-label={`Open lead details for ${l.name}`}
                      className="min-w-0 truncate text-left font-bold text-slate-900 underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-600"
                    >
                      {l.name}
                    </button>
                    {l.telegramChatId ? (
                      <span className="shrink-0 text-[10px] bg-slate-200 px-2 py-0.5 rounded-full">{l.status}</span>
                    ) : l.status === 'Converted' ? (
                      <span className="shrink-0 text-[10px] bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full">Converted</span>
                    ) : (
                      <select
                        aria-label={`Status for ${l.name}`}
                        value={l.status}
                        onChange={async (event) => {
                          const nextStatus = event.target.value as TelegramLead['status'];
                          try {
                            await updateLeadStatus(l.id, nextStatus);
                            setActiveLeadForReply((current) => current?.id === l.id ? { ...current, status: nextStatus } : current);
                          } catch (error) {
                            window.alert(error instanceof Error ? error.message : 'Lead status update failed.');
                          }
                        }}
                        className="shrink-0 text-[10px] bg-white border border-slate-300 rounded-full px-2 py-1"
                      >
                        {(['New', 'Contacted', 'Qualified', 'Closed'] as const).map((status) => (
                          <option key={status} value={status}>{status}</option>
                        ))}
                      </select>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      activeLeadForReplyIdRef.current = l.id;
                      setActiveLeadForReply(l);
                      setReplyText('');
                      setPropertyNoteError('');
                      setLeadConversionMessage('');
                    }}
                    aria-pressed={activeLeadForReply?.id === l.id}
                    aria-label={`Open enquiry details for ${l.name}`}
                    className="mt-1 block w-full rounded text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-600"
                  >
                    <span className="flex items-center gap-1.5">
                      <span className={`text-[9px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full ${l.source === 'contact_form' ? 'bg-violet-100 text-violet-700' : l.source === 'property_marketplace' ? 'bg-emerald-100 text-emerald-700' : l.source === 'ai_chat' ? 'bg-sky-100 text-sky-700' : 'bg-slate-200 text-slate-600'}`}>
                        {l.source === 'contact_form' ? 'Website Contact Form' : l.source === 'property_marketplace' ? 'Property For Sale' : l.source === 'ai_chat' ? 'AI Chat' : l.source === 'telegram' ? 'Telegram' : l.source || 'Other'}
                      </span>
                    </span>
                    <span className="mt-1 block text-slate-600 text-[11px] font-semibold">{l.serviceRequired}</span>
                    <span className="mt-0.5 block text-slate-500 text-[10px]">{l.location} • Budget: {l.budget}</span>
                  </button>
                  {!l.telegramChatId && (
                    <div className="mt-2">
                      <label htmlFor={`lead-assignee-${l.id}`} className="mb-1 block text-[10px] font-semibold text-slate-500">Assigned KlickKar Partner</label>
                      <select
                        id={`lead-assignee-${l.id}`}
                        aria-label={`Assign lead for ${l.name}`}
                        value={pendingLeadAssignments[l.id] ?? l.assignedTo ?? ''}
                        disabled={savingLeadAssignmentId === l.id}
                        onChange={(event) => setPendingLeadAssignments((current) => ({ ...current, [l.id]: event.target.value }))}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-[11px] font-medium text-slate-700 disabled:opacity-60"
                      >
                        <option value="">Unassigned</option>
                        {!users.some((user) => user.role === 'provider' && user.status === 'Active') && (
                          <option value="__no_active_providers" disabled>No active provider accounts available</option>
                        )}
                        {l.assignedTo && !users.some((user) => user.id === l.assignedTo && user.role === 'provider' && user.status === 'Active') && (
                          <option value={l.assignedTo}>{l.assignedToName || 'Previously assigned provider'} (inactive)</option>
                        )}
                        {users.filter((user) => user.role === 'provider' && user.status === 'Active').map((user) => (
                          <option key={user.id} value={user.id}>{user.name} · {user.partnerType === 'field_sales' ? 'Field Sales' : user.partnerType === 'technician' ? 'Technician' : user.partnerType === 'vendor' ? 'Vendor' : 'Type not set'}{user.companyName ? ` · ${user.companyName}` : ''}</option>
                        ))}
                      </select>
                      {pendingLeadAssignments[l.id] !== undefined && pendingLeadAssignments[l.id] !== (l.assignedTo || '') && (
                        <button
                          type="button"
                          disabled={savingLeadAssignmentId === l.id || pendingLeadAssignments[l.id] === '__no_active_providers'}
                          onClick={async () => {
                            const selectedProviderId = pendingLeadAssignments[l.id] || null;
                            const selectedProvider = users.find((user) => user.id === selectedProviderId && user.role === 'provider' && user.status === 'Active');
                            if (selectedProviderId && !selectedProvider) {
                              window.alert('Please select an active KlickKar Partner before submitting this assignment.');
                              return;
                            }
                            const confirmation = selectedProvider
                              ? `Confirm assigning this lead to ${selectedProvider.name}${selectedProvider.companyName ? ` · ${selectedProvider.companyName}` : ''}?`
                              : 'Confirm removing the current Partner assignment?';
                            if (!window.confirm(confirmation)) return;
                            setSavingLeadAssignmentId(l.id);
                            try {
                              await assignLeadToProvider(l.id, selectedProviderId);
                              setActiveLeadForReply((current) => current?.id === l.id
                                ? { ...current, assignedTo: selectedProviderId || undefined, assignedToName: selectedProvider?.name }
                                : current);
                              setPendingLeadAssignments((current) => {
                                const next = { ...current };
                                delete next[l.id];
                                return next;
                              });
                              window.alert(selectedProvider
                                ? `Lead successfully assigned to ${selectedProvider.name}.`
                                : 'Partner assignment successfully removed.');
                            } catch (error) {
                              window.alert(error instanceof Error ? error.message : 'Partner assignment failed. Please retry.');
                            } finally {
                              setSavingLeadAssignmentId((current) => current === l.id ? null : current);
                            }
                          }}
                          className="mt-2 w-full rounded-lg bg-sky-700 px-3 py-2 text-[11px] font-bold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {savingLeadAssignmentId === l.id ? 'Submitting assignment…' : 'Submit Assignment'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
              {propertyLeadsHasMore && (
                <button
                  type="button"
                  disabled={propertyLeadsLoading}
                  onClick={() => void loadMorePropertyLeads()}
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {propertyLeadsLoading ? 'Loading older enquiries…' : 'Load older website enquiries'}
                </button>
              )}
            </div>

            {/* Conversation Window */}
            <div className="lg:col-span-2 bg-slate-50 rounded-2xl p-5 border border-slate-200 flex flex-col justify-between h-[450px]">
              {activeLeadForReply ? (
                <>
                  <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                    <div>
                      <div className="font-bold text-sm text-slate-900">{activeLeadForReply.name}</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        Source: {activeLeadForReply.source === 'contact_form' ? 'Website Contact Form' : activeLeadForReply.source === 'property_marketplace' ? 'Property For Sale' : activeLeadForReply.source === 'ai_chat' ? 'AI Chat' : activeLeadForReply.source || 'Other'}
                      </div>
                      <div className="text-xs text-slate-500">
                        Phone: {activeLeadForReply.phone} • {activeLeadForReply.id.startsWith('lead-tg-') ? 'Website preview lead' : activeLeadForReply.telegramChatId ? 'Telegram lead' : 'Website enquiry'}
                      </div>
                    </div>

                    {activeLeadForReply.telegramChatId ? (
                      <div className="text-right">
                        <button
                          onClick={() => void handleLeadConversion(activeLeadForReply.id)}
                          disabled={convertingLeadId === activeLeadForReply.id}
                          title="Creates a local admin preview only; it does not create an official database booking."
                          className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs px-3 py-1.5 rounded-xl cursor-pointer"
                        >
                          {convertingLeadId === activeLeadForReply.id ? 'Creating…' : 'Create Booking Preview'}
                        </button>
                        <p className="mt-1 text-[10px] text-slate-500">Local preview only — not an official or customer-confirmed booking.</p>
                      </div>
                    ) : /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(activeLeadForReply.id) ? (
                      <div className="text-right">
                        <button
                          onClick={() => void handleLeadConversion(activeLeadForReply.id)}
                          disabled={convertingLeadId === activeLeadForReply.id || activeLeadForReply.status === 'Converted' || Boolean(activeLeadForReply.linkedBookingId)}
                          title="Creates an official database-backed booking and links it to this lead."
                          className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs px-3 py-1.5 rounded-xl cursor-pointer"
                        >
                          {convertingLeadId === activeLeadForReply.id ? 'Creating…' : 'Create Official Booking'}
                        </button>
                        <p className="mt-1 text-[10px] text-slate-500">Saved to the database with duplicate-conversion protection.</p>
                      </div>
                    ) : (
                      <span className="text-[10px] text-slate-500 text-right max-w-36">This preview lead cannot create an official database booking.</span>
                    )}
                  </div>

                  {leadConversionMessage && (
                    <p role="status" className="mt-2 text-xs text-slate-600">{leadConversionMessage}</p>
                  )}

                  {/* Messages Feed */}
                  <div className="flex-1 overflow-y-auto space-y-3 p-2 my-3">
                    {activeLeadForReply.chatHistory.length === 0 ? (
                      <p className="py-8 text-center text-xs text-slate-500">No conversation messages are available for this lead yet.</p>
                    ) : activeLeadForReply.chatHistory.map((m, idx) => (
                      <div
                        key={idx}
                        className={`flex flex-col ${
                          m.sender === 'user' ? 'items-start' : 'items-end'
                        }`}
                      >
                        <div
                          className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-xs ${
                            m.sender === 'user'
                              ? 'bg-white border border-slate-200 text-slate-800'
                              : m.sender === 'bot'
                              ? 'bg-sky-100 text-sky-900'
                              : 'bg-rose-600 text-white'
                          }`}
                        >
                          <div className="text-[9px] font-bold opacity-75 uppercase mb-0.5">
                            {m.sender === 'user' ? 'Customer' : m.sender === 'bot' ? 'Automated Bot' : 'Admin'}
                          </div>
                          <p>{m.message}</p>
                          <span className="text-[9px] opacity-60 text-right block mt-0.5">
                            {m.timestamp}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Reply Input */}
                  {activeLeadForReply.telegramChatId ? (
                    <div className="space-y-2 border-t border-slate-200 pt-3">
                      <p className="text-[10px] text-slate-500">Local admin preview only — this message is not sent to Telegram or the customer.</p>
                      <form onSubmit={handleSendLeadReply} className="flex gap-2">
                        <input
                          type="text"
                          placeholder="Add local preview message..."
                          maxLength={2000}
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          className="flex-1 bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
                        />
                        <button
                          type="submit"
                          className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs px-4 py-2 rounded-xl flex items-center gap-1 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Add Preview</span>
                        </button>
                      </form>
                    </div>
                  ) : activeLeadForReply.id.startsWith('lead-tg-') ? (
                    <p className="border-t border-slate-200 pt-3 text-[10px] text-slate-500">
                      Website preview only — no customer reply or database note can be sent from this local demo.
                    </p>
                  ) : (
                    <form onSubmit={handleSavePropertyLeadNote} className="space-y-2 border-t border-slate-200 pt-3">
                      <p className="text-[10px] text-slate-500">Internal admin note only — this is saved to the database and is not sent to the customer.</p>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          maxLength={2000}
                          placeholder="Add internal follow-up note..."
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          className="flex-1 bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
                        />
                        <button
                          type="submit"
                          disabled={savingPropertyNote || !replyText.trim()}
                          className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs px-4 py-2 rounded-xl disabled:opacity-50"
                        >
                          {savingPropertyNote ? 'Saving…' : 'Save Note'}
                        </button>
                      </div>
                      {propertyNoteError && <p role="alert" className="text-[11px] text-rose-700">{propertyNoteError}</p>}
                    </form>
                  )}
                </>
              ) : (
                <div className="flex flex-col items-center justify-center h-full text-slate-400 text-xs">
                  <Send className="w-10 h-10 mb-2 opacity-40" />
                  <span>Select a captured lead from the left to view message history or reply.</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 8: USERS & RBAC MANAGEMENT */}
      {activeTab === 'users_rbac' && (
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Users className="w-5 h-5 text-rose-600" />
                <span>Role-Based Access Control (RBAC) & Accounts</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Manage role-based access for Administrators, KlickKar Partners, and Customers.
              </p>
            </div>
            <button
              onClick={() => { resetNewUserForm(); setUserActionError(''); setShowUserModal(true); }}
              className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>Add New Account</span>
            </button>
          </div>

          {userActionError && !showUserModal && !resetPassModalUser && (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{userActionError}</p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-700 font-bold uppercase tracking-wider text-[10px]">
                  <th className="p-3 rounded-l-lg">User Name & Firm</th>
                  <th className="p-3">Email & Phone</th>
                  <th className="p-3">Role</th>
                  <th className="p-3">Partner Type</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Last Login</th>
                  <th className="p-3 text-right rounded-r-lg">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-3">
                      <div className="font-bold text-slate-900">{u.name}</div>
                      {u.companyName && (
                        <div className="text-[11px] text-slate-500">{u.companyName}</div>
                      )}
                    </td>
                    <td className="p-3">
                      <div className="text-slate-800 font-mono">{u.email}</div>
                      <div className="text-[11px] text-slate-500">{u.phone}</div>
                    </td>
                    <td className="p-3">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase border ${
                          u.role === 'admin'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : u.role === 'provider'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-blue-50 text-blue-700 border-blue-200'
                        }`}
                      >
                        {u.role === 'provider' ? 'KlickKar Partner' : u.role}
                      </span>
                    </td>
                    <td className="p-3">
                      {u.role === 'provider' ? (
                        <div className="flex min-w-44 items-center gap-2">
                          <select
                            aria-label={'Partner type for ' + u.name}
                            value={pendingPartnerTypes[u.id] ?? u.partnerType ?? ''}
                            disabled={savingPartnerTypeId === u.id}
                            onChange={(e) => setPendingPartnerTypes((previous) => ({
                              ...previous,
                              [u.id]: e.target.value as NonNullable<UserAccount['partnerType']>,
                            }))}
                            className="min-w-0 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] text-slate-800"
                          >
                            <option value="" disabled>Select type</option>
                            <option value="vendor">Vendor</option>
                            <option value="technician">Technician</option>
                            <option value="field_sales">Field Sales</option>
                          </select>
                          {pendingPartnerTypes[u.id] && pendingPartnerTypes[u.id] !== u.partnerType && (
                            <button
                              type="button"
                              onClick={() => void handleSavePartnerType(u.id, pendingPartnerTypes[u.id])}
                              disabled={savingPartnerTypeId !== null}
                              className="rounded-lg bg-amber-600 px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                            >
                              {savingPartnerTypeId === u.id ? 'Saving…' : 'Save'}
                            </button>
                          )}
                        </div>
                      ) : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="p-3">
                      <button
                        onClick={async () => {
                          setUserActionError('');
                          try {
                            await updateUserStatus(u.id, u.status === 'Active' ? 'Suspended' : 'Active');
                          } catch (error) {
                            setUserActionError(error instanceof Error ? error.message : 'Unable to update account status.');
                          }
                        }}
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full cursor-pointer ${
                          u.status === 'Active'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                        title="Click to toggle Active / Suspended"
                      >
                        {u.status}
                      </button>
                    </td>
                    <td className="p-3 text-slate-500 text-[11px]">{u.lastLogin || 'Never'}</td>
                    <td className="p-3 text-right space-x-2">
                      <button
                        onClick={() => {
                          setUserActionError('');
                          setResetPassModalUser(u);
                          setNewPassVal('');
                        }}
                        className="text-blue-600 hover:underline font-bold text-[11px] cursor-pointer"
                      >
                        Reset Password
                      </button>

                      {u.id !== currentUser.id && (
                        <button
                          onClick={() => {
                            if (confirm(`Delete account for ${u.name}?`)) {
                              void deleteUser(u.id).catch((error: unknown) => {
                                setUserActionError(error instanceof Error ? error.message : 'Unable to disable user account.');
                              });
                            }
                          }}
                          className="text-rose-600 hover:underline font-bold text-[11px] cursor-pointer"
                        >
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 9: COMPANY SETTINGS */}
      {activeTab === 'settings' && (
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-6">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Landmark className="w-5 h-5 text-slate-700" />
              <span>Official Company Statutory & Banking Parameters</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              These details strictly appear on all official GST tax invoices, quotations, and footers.
            </p>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Runtime database target</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Confirm the application is connected to its configured Neon branch before staging changes. No branch IDs or connection details are displayed.
                </p>
              </div>
              <button
                type="button"
                onClick={checkDatabaseTarget}
                disabled={databaseTargetStatus === 'checking'}
                className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
              >
                {databaseTargetStatus === 'checking' ? 'Checking…' : 'Verify database target'}
              </button>
            </div>
            <div role="status" aria-live="polite" className="flex items-center gap-2 text-xs">
              {databaseTargetStatus === 'verified' ? (
                <><ShieldCheck className="h-4 w-4 text-emerald-700" /><span className="font-semibold text-emerald-800">Verified — runtime database matches the configured branch.</span></>
              ) : databaseTargetStatus === 'unverified' ? (
                <><ShieldAlert className="h-4 w-4 text-amber-700" /><span className="font-semibold text-amber-800">{databaseTargetConfigured ? 'Branch mismatch — staging changes must remain blocked.' : 'Expected branch is not configured — staging changes must remain blocked.'}</span></>
              ) : databaseTargetStatus === 'unavailable' ? (
                <><AlertTriangle className="h-4 w-4 text-rose-700" /><span className="font-semibold text-rose-800">Unable to verify database target. Check runtime connectivity and configuration.</span></>
              ) : (
                <><ShieldAlert className="h-4 w-4 text-slate-500" /><span className="text-slate-600">Not checked in this session.</span></>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Edit company and bank details</h3>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-600">
                  Changes are saved to the admin-only settings store. Integration credentials are not stored here.
                </p>
                <span role="status" aria-live="polite" className={`text-xs font-semibold ${settingsPersistenceStatus === 'saved' || settingsPersistenceStatus === 'ready' ? 'text-emerald-700' : settingsPersistenceStatus === 'error' ? 'text-rose-700' : 'text-slate-600'}`}>
                  {settingsPersistenceStatus === 'loading' ? 'Loading settings…'
                    : settingsPersistenceStatus === 'saving' ? 'Saving…'
                      : settingsPersistenceStatus === 'saved' ? 'Saved'
                        : settingsPersistenceStatus === 'error' ? 'Save unavailable — check database connection'
                          : settingsPersistenceStatus === 'ready' ? 'Ready to edit' : 'Not connected'}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="text-xs font-semibold text-slate-700">
                Legal entity
                <input value={settings.legalEntity} maxLength={250} onChange={(event) => updateSettings({ legalEntity: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                GSTIN
                <input value={settings.gstin} maxLength={32} onChange={(event) => updateSettings({ gstin: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                CIN
                <input value={settings.cin} maxLength={32} onChange={(event) => updateSettings({ cin: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                PAN
                <input value={settings.pan} maxLength={20} onChange={(event) => updateSettings({ pan: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                TAN
                <input value={settings.tan} maxLength={20} onChange={(event) => updateSettings({ tan: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                MSME / Udyam
                <input value={settings.msme} maxLength={64} onChange={(event) => updateSettings({ msme: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Bank account holder
                <input value={settings.bankAccount.accountHolder} maxLength={160} onChange={(event) => updateSettings({ bankAccount: { ...settings.bankAccount, accountHolder: event.target.value } })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Bank name
                <input value={settings.bankAccount.bankName} maxLength={160} onChange={(event) => updateSettings({ bankAccount: { ...settings.bankAccount, bankName: event.target.value } })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Account number
                <input type={showBankAccountNumber ? 'text' : 'password'} value={settings.bankAccount.accountNumber} maxLength={64} autoComplete="off" aria-label="Bank account number" onChange={(event) => updateSettings({ bankAccount: { ...settings.bankAccount, accountNumber: event.target.value } })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal font-mono" />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                IFSC
                <input value={settings.bankAccount.ifsc} maxLength={20} autoComplete="off" onChange={(event) => updateSettings({ bankAccount: { ...settings.bankAccount, ifsc: event.target.value } })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal font-mono uppercase" />
              </label>
              <label className="text-xs font-semibold text-slate-700 md:col-span-2">
                Bank branch
                <input value={settings.bankAccount.branch} maxLength={160} onChange={(event) => updateSettings({ bankAccount: { ...settings.bankAccount, branch: event.target.value } })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal" />
              </label>
            </div>
          </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
              <h3 className="font-bold text-slate-900 uppercase text-[11px]">Mitaksh Infra Statutory Record</h3>
              <div className="flex justify-between py-1 border-b border-slate-200">
                <span className="text-slate-500">Legal Entity:</span>
                <span className="font-bold">{settings.legalEntity}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-200">
                <span className="text-slate-500">GSTIN:</span>
                <span className="font-mono font-bold text-blue-700">{settings.gstin}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-200">
                <span className="text-slate-500">CIN:</span>
                <span className="font-mono font-bold">{settings.cin}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-200">
                <span className="text-slate-500">PAN / TAN:</span>
                <span className="font-mono font-bold">{settings.pan} / {settings.tan}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">MSME Udyam:</span>
                <span className="font-mono font-bold">{settings.msme}</span>
              </div>
            </div>

            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
              <h3 className="font-bold text-slate-900 uppercase text-[11px]">Kotak Mahindra Current Account</h3>
              <div className="flex justify-between py-1 border-b border-slate-200">
                <span className="text-slate-500">Account Holder:</span>
                <span className="font-bold">{settings.bankAccount.accountHolder}</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 py-1 border-b border-slate-200">
                <span className="text-slate-500">Account Number:</span>
                <span className="flex items-center gap-2">
                  <span className="font-mono font-bold text-blue-700">{showBankAccountNumber ? settings.bankAccount.accountNumber || 'Not configured' : settings.bankAccount.accountNumber ? maskBankAccountNumber(settings.bankAccount.accountNumber) : 'Not configured'}</span>
                  {settings.bankAccount.accountNumber && (
                    <button type="button" onClick={() => setShowBankAccountNumber((visible) => !visible)} aria-label={showBankAccountNumber ? 'Hide bank account number' : 'Reveal bank account number'} aria-pressed={showBankAccountNumber} className="rounded-md border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100">
                      <span className="inline-flex items-center gap-1"><Eye className="h-3 w-3" />{showBankAccountNumber ? 'Hide' : 'Reveal'}</span>
                    </button>
                  )}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-200">
                <span className="text-slate-500">IFSC Code:</span>
                <span className="font-mono font-bold text-blue-700">{settings.bankAccount.ifsc}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500">Branch:</span>
                <span>{settings.bankAccount.branch}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT SERVICE */}
      {showServiceModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-bold text-slate-900">
              {editingService ? `Edit Service: ${editingService.name}` : 'Add New Service'}
            </h3>

            <form onSubmit={handleSaveService} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Service Name *</label>
                <input
                  type="text"
                  maxLength={200}
                  value={serviceName}
                  onChange={(e) => setServiceName(e.target.value)}
                  required
                  placeholder="e.g. Modular Security Guard Cabin"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Category</label>
                  <select
                    value={serviceCategory}
                    onChange={(e) => setServiceCategory(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs"
                  >
                    <option value="Prefabrication">Prefabrication</option>
                    <option value="Fabrication">Fabrication</option>
                    <option value="Automation">Automation</option>
                    <option value="Security">Security</option>
                    <option value="Renovation">Renovation</option>
                    <option value="Construction">Construction</option>
                    <option value="Maintenance">Maintenance</option>
                    <option value="KlickKar Property">KlickKar Property</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">HSN / SAC Code</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={serviceHsn}
                    onChange={(e) => setServiceHsn(e.target.value)}
                    placeholder="Enter confirmed code if applicable"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Base Price (₹)</label>
                  <input
                    type="number"
                    value={servicePrice}
                    onChange={(e) => setServicePrice(Number(e.target.value))}
                    required={!servicePriceOnRequest}
                    disabled={servicePriceOnRequest}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono disabled:opacity-50"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Pricing Unit</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={serviceUnit}
                    onChange={(e) => setServiceUnit(e.target.value)}
                    placeholder="per unit / per sq. ft / per job"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700">
                <input type="checkbox" checked={servicePriceOnRequest} onChange={(e) => setServicePriceOnRequest(e.target.checked)} />
                Show price as “Price on Request” (no public fixed estimate)
              </label>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Image URL</label>
                <input
                  type="url"
                  maxLength={2048}
                  value={serviceImg}
                  onChange={(e) => setServiceImg(e.target.value)}
                  placeholder="https://images.unsplash.com/..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Description</label>
                <textarea
                  rows={2}
                  maxLength={4000}
                  value={serviceDesc}
                  onChange={(e) => setServiceDesc(e.target.value)}
                  placeholder="Detailed engineering scope of work..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs"
                ></textarea>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Features (One per line)</label>
                <textarea
                  rows={3}
                  maxLength={25049}
                  value={serviceFeatures}
                  onChange={(e) => setServiceFeatures(e.target.value)}
                  placeholder="Feature 1&#10;Feature 2&#10;Feature 3"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs font-mono"
                ></textarea>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Estimated Completion Time</label>
                  <input value={serviceEstimatedDuration} onChange={(e) => setServiceEstimatedDuration(e.target.value)} maxLength={120} placeholder="e.g. 2–3 hours; site assessment required" className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Indicative Price Range (₹)</label>
                  <div className="flex gap-2">
                    <input aria-label="Indicative minimum price" type="number" min="0" step="1" value={serviceIndicativeMin} onChange={(e) => setServiceIndicativeMin(e.target.value)} placeholder="Min" className="w-full min-w-0 bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs" />
                    <input aria-label="Indicative maximum price" type="number" min="0" step="1" value={serviceIndicativeMax} onChange={(e) => setServiceIndicativeMax(e.target.value)} placeholder="Max" className="w-full min-w-0 bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs" />
                  </div>
                  <p className="mt-1 text-[10px] text-amber-700">Reference only; not an approved customer quote or final KlickKar price.</p>
                </div>
              </div>
              {[
                ['Benefits (one per line)', serviceBenefits, setServiceBenefits],
                ["What's Included (one per line)", serviceIncluded, setServiceIncluded],
                ["What's Not Included (one per line)", serviceExcluded, setServiceExcluded],
                ['Service Process (one step per line)', serviceProcess, setServiceProcess],
                ['FAQs (one question/answer per line)', serviceFaqs, setServiceFaqs],
              ].map(([label, value, setter]) => (
                <div key={label as string}>
                  <label className="block font-bold text-slate-700 uppercase mb-1">{label as string}</label>
                  <textarea rows={2} maxLength={30000} value={value as string} onChange={(e) => (setter as (value: string) => void)(e.target.value)} placeholder="Add one item per line" className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs" />
                </div>
              ))}
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Pricing Note / Conditions</label>
                <textarea rows={2} maxLength={500} value={servicePricingNote} onChange={(e) => setServicePricingNote(e.target.value)} placeholder="Mention inspection, material or scope conditions for this reference range." className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs" />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="popCheck"
                  checked={servicePopular}
                  onChange={(e) => setServicePopular(e.target.checked)}
                  className="accent-rose-600 rounded"
                />
                <label htmlFor="popCheck" className="text-xs font-bold text-slate-700 cursor-pointer">
                  Mark as Popular / Featured Service
                </label>
              </div>

              {serviceValidationError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{serviceValidationError}</p>}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowServiceModal(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-xl shadow-xs"
                >
                  {editingService ? 'Save Changes' : 'Create Service'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CREATE OFFER */}
      {showOfferModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Create Promotional Discount Offer</h3>

            <form onSubmit={handleSaveOffer} className="space-y-3 text-xs">
              {offerValidationError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{offerValidationError}</p>}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Coupon Code *</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={offerCode}
                    onChange={(e) => setOfferCode(e.target.value)}
                    required
                    placeholder="e.g. MONSOON15"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono font-bold uppercase"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Discount % *</label>
                  <input
                    type="number"
                    min="1"
                    max="50"
                    value={offerPercent}
                    onChange={(e) => setOfferPercent(Number(e.target.value))}
                    required
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Offer Title *</label>
                <input
                  type="text"
                  maxLength={200}
                  value={offerTitle}
                  onChange={(e) => setOfferTitle(e.target.value)}
                  required
                  placeholder="e.g. Pre-Fabrication Seasonal Rebate"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Max Cap (₹)</label>
                <input
                  type="number"
                  value={offerMax}
                  onChange={(e) => setOfferMax(Number(e.target.value))}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Description</label>
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={offerDesc}
                  onChange={(e) => setOfferDesc(e.target.value)}
                  placeholder="Terms and conditions..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs"
                ></textarea>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Valid Until</label>
                <input
                  type="date"
                  min={getTodayDateOnly()}
                  value={offerValidTill}
                  onChange={(e) => setOfferValidTill(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowOfferModal(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-xl shadow-xs"
                >
                  Publish Offer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD NEW USER */}
      {showUserModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Add User / Partner Account</h3>

            <form onSubmit={handleSaveNewUser} className="space-y-3 text-xs">
              {userActionError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-rose-700">{userActionError}</p>}
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Account Role *</label>
                <select
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold"
                >
                  <option value="provider">KlickKar Partner</option>
                  <option value="customer">Customer</option>
                </select>
              </div>

              {newUserRole === 'provider' && (
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Partner Type *</label>
                  <select
                    value={newUserPartnerType}
                    onChange={(e) => setNewUserPartnerType(e.target.value as NonNullable<UserAccount['partnerType']>)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold"
                  >
                    <option value="vendor">Vendor</option>
                    <option value="technician">Technician</option>
                    <option value="field_sales">Field Sales</option>
                  </select>
                  <p className="mt-1 text-[11px] text-slate-500">All three use the same KlickKar Partner login. This type identifies the partner's work function.</p>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Full Name *</label>
                <input
                  type="text"
                  value={newUserName}
                  maxLength={160}
                  onChange={(e) => setNewUserName(e.target.value)}
                  required
                  placeholder="e.g. Satish Sharma"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Email *</label>
                <input
                  type="email"
                  value={newUserEmail}
                  maxLength={254}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  required
                  placeholder="satish@example.com"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Password *</label>
                <input
                  type="password"
                  value={newUserPass}
                  onChange={(e) => setNewUserPass(e.target.value)}
                  required
                  minLength={12}
                  maxLength={256}
                  autoComplete="new-password"
                  placeholder="Set initial password (12+ characters)"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Phone</label>
                  <input
                    type="tel"
                    value={newUserPhone}
                    maxLength={40}
                    onChange={(e) => setNewUserPhone(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Firm Name</label>
                  <input
                    type="text"
                    value={newUserCompany}
                    maxLength={160}
                    onChange={(e) => setNewUserCompany(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => { setShowUserModal(false); resetNewUserForm(); setUserActionError(''); }}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={userActionLoading}
                  className="px-5 py-2.5 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-xl shadow-xs disabled:opacity-50"
                >
                  {userActionLoading ? 'Creating…' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: RESET PASSWORD */}
      {resetPassModalUser && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Reset Password for {resetPassModalUser.name}
            </h3>
            <p className="text-xs text-slate-500">
              Account: {resetPassModalUser.email} ({resetPassModalUser.role})
            </p>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (newPassVal.length < 12 || newPassVal.length > 256 || userActionLoading) return;
                setUserActionLoading(true);
                setUserActionError('');
                try {
                  await resetUserPassword(resetPassModalUser.id, newPassVal);
                  setResetPassModalUser(null);
                  setNewPassVal('');
                } catch (error) {
                  setUserActionError(error instanceof Error ? error.message : 'Unable to reset account password.');
                } finally {
                  setUserActionLoading(false);
                }
              }}
              className="space-y-3"
            >
              {userActionError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{userActionError}</p>}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                  New Password
                </label>
                <input
                  type="password"
                  required
                  minLength={12}
                  maxLength={256}
                  autoComplete="new-password"
                  value={newPassVal}
                  onChange={(e) => setNewPassVal(e.target.value)}
                  placeholder="Enter new password (12+ characters)"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetPassModalUser(null)}
                  disabled={userActionLoading}
                  className="px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-lg disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={userActionLoading}
                  className="px-4 py-1.5 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50"
                >
                  {userActionLoading ? 'Updating…' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CREATE CUSTOM INVOICE */}
      {showCreateInvoiceModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-bold text-slate-900">{pendingInvoiceQuotationId ? 'Convert Approved Quotation to GST Invoice' : 'Generate Official GST Tax Invoice'}</h3>
            <p className="text-xs text-slate-500">
              Under Mitaksh Infra (OPC) Private Limited • GSTIN: {settings.gstin}
            </p>

            <form onSubmit={handleCreateCustomInvoice} className="space-y-3 text-xs">
              {!pendingInvoiceQuotationId && (
                <>
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Customer / Firm Name *</label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={newInvCustomer}
                  onChange={(e) => setNewInvCustomer(e.target.value)}
                  placeholder="e.g. Apex Industrial Solutions Ltd"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Phone Number</label>
                  <input
                    type="tel"
                    maxLength={40}
                    value={newInvPhone}
                    onChange={(e) => setNewInvPhone(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Client GSTIN</label>
                  <input
                    type="text"
                    maxLength={30}
                    value={newInvGstin}
                    onChange={(e) => setNewInvGstin(e.target.value)}
                    placeholder="e.g. 09AABCS1429B1Z8"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono uppercase"
                  />
                </div>
              </div>
                </>
              )}

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Place of Supply *</label>
                <select
                  required
                  value={newInvPlaceOfSupply}
                  onChange={(e) => setNewInvPlaceOfSupply(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold"
                >
                  <option value="">Select actual state / place of supply</option>
                  {Object.entries(GST_STATE_CODES).map(([stateCode, stateName]) => (
                    <option key={stateCode} value={`${stateCode}-${stateName}`}>
                      {stateCode}-{stateName}{stateCode === '09' ? ' (Intra-State: CGST + SGST)' : ' (Inter-State: IGST)'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Site / Billing Address</label>
                <input
                  type="text"
                  required
                  maxLength={300}
                  value={newInvAddress}
                  onChange={(e) => setNewInvAddress(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Service Description</label>
                <input
                  type="text"
                  required
                  maxLength={500}
                  value={newInvDesc}
                  onChange={(e) => setNewInvDesc(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">HSN/SAC Code (if applicable)</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={newInvHsn}
                    onChange={(e) => setNewInvHsn(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Taxable Amount (₹) *</label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    max="100000000"
                    step="0.01"
                    value={newInvAmount}
                    onChange={(e) => setNewInvAmount(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Applicable GST Rate (%) *</label>
                  <input
                    type="number"
                    required
                    min="0"
                    max="28"
                    step="0.01"
                    value={newInvGstRate}
                    onChange={(e) => setNewInvGstRate(e.target.value === '' ? '' : Number(e.target.value))}
                    aria-describedby="invoice-gst-rate-help"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono font-bold"
                  />
                  <p id="invoice-gst-rate-help" className="mt-1 text-[10px] text-slate-500">Enter the rate confirmed for the service / HSN-SAC. No default rate is assumed.</p>
                </div>
              </div>

              <div className="p-3 bg-blue-50 rounded-xl text-blue-900 border border-blue-200">
                <div className="flex justify-between font-bold gap-3">
                  {newInvGstRate !== '' && Number.isFinite(newInvAmount) && newInvAmount > 0 && isValidGstPlaceOfSupply(newInvPlaceOfSupply) ? (
                    <>
                      <span>Grand Total (including {newInvGstRate}% GST):</span>
                      <span>{formatINR(calculateGSTBreakdown(newInvAmount, newInvPlaceOfSupply.slice(0, 2), newInvGstRate).grandTotal)}</span>
                    </>
                  ) : (
                    <span>Select place of supply, taxable amount and applicable GST rate to preview the total.</span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowCreateInvoiceModal(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white rounded-xl shadow-xs"
                >
                  Generate Tax Invoice
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
