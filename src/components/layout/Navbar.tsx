import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { ASSETS } from '../../data/companyDetails';
import { UserRole } from '../../types';
import {
  Phone,
  ShieldCheck,
  User,
  Wrench,
  Building2,
  Menu,
  X,
  FileText,
  Send,
  Calendar,
  ChevronDown,
  LogOut,
  LogIn,
  KeyRound,
  Sparkles,
  Search,
  Home,
  Info,
  Factory,
  Hammer,
  Cog,
  BriefcaseBusiness,
  Building,
  PhoneCall,
} from 'lucide-react';

export const Navbar: React.FC = () => {
  const {
    role,
    setRole,
    activeNav,
    setActiveNav,
    currentUser,
    logout,
    openAuthModal,
    setIsBookingModalOpen,
    setIsTelegramModalOpen,
    settings,
    services,
  } = useApp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarSearchQuery, setSidebarSearchQuery] = useState('');
  const mobileMenuToggleRef = useRef<HTMLButtonElement>(null);
  const [showPortalDropdown, setShowPortalDropdown] = useState(false);
  const [openCategoryDropdown, setOpenCategoryDropdown] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchResults, setShowSearchResults] = useState(false);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;

      if (mobileMenuOpen) {
        setMobileMenuOpen(false);
        mobileMenuToggleRef.current?.focus();
      }
      setOpenCategoryDropdown(null);
      setShowPortalDropdown(false);
      setShowSearchResults(false);
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [mobileMenuOpen]);

  // Main navigation follows the approved KlickKar information architecture.
  // Service families live under Our Services to avoid duplicate top-level destinations.
  const navItems = [
    { id: 'home', label: 'Home' },
    { id: 'about', label: 'About Us' },
    { id: 'prefabrication', label: 'Prefabrication' },
    { id: 'fabrication', label: 'Fabrication' },
    { id: 'automation', label: 'Automation' },
    { id: 'security', label: 'Security' },
    { id: 'services', label: 'Our Services' },
    { id: 'klickkar-property', label: 'KlickKar Property' },
    { id: 'contact', label: 'Contact Us' },
  ];

  const categoryGroups: Record<string, string[]> = {
    prefabrication: ['Porta Cabin', 'Guard Cabin', 'Portable Office', 'Portable Toilet', 'Metal Structure'],
    fabrication: ['Gate', 'Grills', 'Railing', 'Balcony Grills', 'Stair', 'Front Elevation', 'Shed'],
    automation: ['Sliding Gate Motor', 'Swing Gate Motor', 'Shutter Motor', 'Video Door Phone', 'Boom Barriers', 'Smart Home Automation'],
    security: ['CCTV', 'Alarm Monitoring', 'Biometric', 'RFID', 'Door Sensors', 'Motion Detectors', 'Smoke/Fire Alarms'],
    services: ['AC Services', 'Maintenance', 'Renovation', 'Construction'],
    'klickkar-property': ['Residential', 'Commercial', 'Industrial', 'Farm House', 'Agricultural'],
  };

  const serviceSubcategories: Record<string, string[]> = {
    'AC Services': [
      'Split AC Cleaning',
      'Window AC Cleaning',
      'Split AC Repair',
      'Window AC Repair',
      'AC Foam-Jet Cleaning (1–5 ACs)',
      'AC Gas Filling (1–5 ACs)',
      'Window AC Installation & Uninstallation',
      'Split AC Installation & Uninstallation',
    ],
    Maintenance: [
      'Sofa & Upholstery Cleaning',
      'Bathroom Deep Cleaning',
      'Home Deep Cleaning',
      'Kitchen Deep Cleaning',
      'Home Water Tank Cleaning',
      'Underground Water Tank Cleaning',
      'Commercial Water Tank Cleaning',
      'Industrial Water Tank Cleaning',
      'Hotel Water Tank Cleaning',
      'Pest Control',
      'Sanitization',
      'Plumber',
      'Carpenter Work',
      'Electrical Work',
      'Masonry Work',
      'Welding Work',
      'Minor Repair Works',
      'Geyser Repair',
      'Inverter Repair',
      'Chimney Repair',
      'Microwave Repair',
      'Refrigerator Repair',
      'Washing Machine Repair',
      'RO/Water Purifier Repair',
      'Cleaning Services',
      'Mattress Cleaning',
      'Floor Deep Cleaning & Polishing',
      'Carpet & Rug Cleaning',
      'Window & Glass Cleaning',
      'Move-in / Move-out Cleaning',
      'Office Deep Cleaning',
      'Balcony Cleaning',
      'Kitchen Chimney Cleaning',
      'Post-Construction Cleaning',
    ],
    CCTV: ['CCTV Installation & Repair'],
    Renovation: [
      'Full Home & Office Remodeling',
      'Kitchen & Bathroom Renovation',
      'Waterproofing & Seepage Solutions',
      'House Paint',
      'Office Paint',
      'POP Work & False Ceiling',
      'False Ceiling',
    ],
    Construction: ['Turnkey Home & Commercial Construction', 'Civil & RCC Structural Work', 'Brickwork, Plastering & Foundation', 'Boundary Wall & Flooring', 'Civil Work'],
  };

  const sidebarFilteredNavItems = navItems.filter((item) => {
    const term = sidebarSearchQuery.trim().toLowerCase();
    if (!term) return true;
    return item.label.toLowerCase().includes(term) ||
      (categoryGroups[item.id] || []).some((category) => category.toLowerCase().includes(term) ||
        (serviceSubcategories[category] || []).some((child) => child.toLowerCase().includes(term)));
  });

  const handleNavClick = (id: string) => {
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      window.dispatchEvent(new Event('hashchange'));
    }
    setActiveNav(id);
    setMobileMenuOpen(false);
    // Restore focus only when closing the mobile drawer; the toggle is hidden on desktop.
    if (mobileMenuOpen) mobileMenuToggleRef.current?.focus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCategoryClick = (parentId: string, categoryLabel: string, subcategoryLabel?: string) => {
    const targetLabel = subcategoryLabel || categoryLabel;
    const normalized = targetLabel.trim().toLowerCase();
    const publishedService = services.find((service) =>
      service.published !== false && service.name.trim().toLowerCase() === normalized
    );

    if (publishedService) {
      window.history.pushState(null, '', `#service/${encodeURIComponent(publishedService.id)}`);
      setActiveNav(`service:${publishedService.id}`);
    } else if (parentId === 'services') {
      // Open an exact published service when available; otherwise show its parent service family.
      const fallbackCategory = subcategoryLabel ? categoryLabel : targetLabel;
      window.history.pushState(null, '', `#services-category/${encodeURIComponent(fallbackCategory.trim())}`);
      setActiveNav(`services-category:${fallbackCategory.trim()}`);
    } else if (parentId === 'klickkar-property') {
      const propertyCategories: Record<string, string> = {
        residential: 'Residential Property',
        commercial: 'Commercial Property',
        industrial: 'Industrial Property',
        'farm house': 'Farm House',
        agricultural: 'Agricultural Property',
      };
      const propertyCategory = propertyCategories[normalized];
      if (propertyCategory) {
        window.history.pushState(null, '', `#property-category/${encodeURIComponent(propertyCategory)}`);
        setActiveNav('klickkar-property');
      } else {
        handleNavClick(parentId);
      }
    } else {
      handleNavClick(parentId);
    }

    // pushState does not emit hashchange; notify already-mounted category views.
    window.dispatchEvent(new Event('hashchange'));
    setOpenCategoryDropdown(null);
    setMobileMenuOpen(false);
    if (mobileMenuOpen) mobileMenuToggleRef.current?.focus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleTrackOrCustomerPortal = () => {
    if (currentUser) {
      if (currentUser.role === 'customer') {
        setActiveNav('customer-portal');
      } else {
        setActiveNav('portal');
      }
    } else {
      openAuthModal('customer');
    }
  };

  return (
    <>
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-xs">
      {/* Lightweight announcement strip: service scope, not a temporary price promotion. */}
      <div role="note" aria-label="KlickKar service announcement" className="bg-blue-700 px-3 py-2 text-center text-[11px] font-semibold tracking-wide text-white sm:text-xs">
        <span className="hidden sm:inline">KlickKar — </span>Fabrication <span aria-hidden="true">•</span> Automation <span aria-hidden="true">•</span> Home Services <span aria-hidden="true">•</span> Property Solutions
      </div>

      {/* Top corporate & auth banner */}
      <div className="bg-slate-900 text-slate-300 text-xs py-1.5 px-4 hidden md:block">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5 text-slate-200">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-400" />
              <span>Mitaksh Infra (OPC) Pvt Ltd</span>
              <span className="text-slate-500">|</span>
              <span className="font-mono text-slate-300">GSTIN: {settings.gstin}</span>
            </span>
            <span className="hidden xl:inline text-slate-400">
              Registered Office: Noida, Uttar Pradesh
            </span>
          </div>

          <div className="flex items-center gap-3">
            {/* Customer Tracking Shortcut */}
            <button
              onClick={handleTrackOrCustomerPortal}
              className="text-sky-300 hover:text-white font-medium flex items-center gap-1 cursor-pointer transition-colors"
              title="Track existing booking, quotation or GST invoice"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Track Orders / GST Invoices</span>
            </button>

            <span className="text-slate-700">|</span>

            {/* Telegram Shortcut */}
            <button
              onClick={() => setIsTelegramModalOpen(true)}
              className="flex items-center gap-1 text-sky-400 hover:text-sky-300 font-medium cursor-pointer transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Enquiry Assistant</span>
            </button>

            <span className="text-slate-700">|</span>

            {/* Phone */}
            <a
              href={`tel:${settings.phone.replace(/\s+/g, '')}`}
              className="flex items-center gap-1 text-amber-300 hover:text-amber-200 font-semibold transition-colors"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>{settings.phone}</span>
            </a>

            <span className="text-slate-700">|</span>

            {/* Authenticated User Session or Login Triggers */}
            {currentUser ? (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    if (currentUser.role === 'customer') {
                      setActiveNav('customer-portal');
                    } else {
                      setActiveNav('portal');
                    }
                  }}
                  className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-all border ${
                    currentUser.role === 'admin'
                      ? 'bg-rose-950 text-rose-300 border-rose-800 hover:bg-rose-900'
                      : currentUser.role === 'provider'
                      ? 'bg-amber-950 text-amber-300 border-amber-800 hover:bg-amber-900'
                      : 'bg-blue-950 text-blue-300 border-blue-800 hover:bg-blue-900'
                  }`}
                  title={`Logged in as ${currentUser.name}`}
                >
                  {currentUser.role === 'admin' && <Building2 className="w-3 h-3 text-rose-400" />}
                  {currentUser.role === 'provider' && <Wrench className="w-3 h-3 text-amber-400" />}
                  {currentUser.role === 'customer' && <User className="w-3 h-3 text-blue-400" />}
                  <span className="max-w-[120px] truncate">{currentUser.name}</span>
                  <span className="text-[10px] opacity-75 uppercase">
                    ({currentUser.role === 'provider' ? 'Vendor' : currentUser.role})
                  </span>
                </button>

                <button
                  onClick={() => {
                    void logout().catch((error) => {
                      window.alert(error instanceof Error ? error.message : 'Logout failed. Please try again.');
                    });
                  }}
                  className="text-slate-400 hover:text-rose-400 text-[11px] flex items-center gap-1 cursor-pointer transition-colors"
                  title="Log out of current session"
                >
                  <LogOut className="w-3 h-3" />
                  <span>Logout</span>
                </button>
              </div>
            ) : (
              <div className="relative">
                <button
                  onClick={() => setShowPortalDropdown(!showPortalDropdown)}
                  className="bg-blue-700 hover:bg-blue-600 text-white px-2.5 py-0.5 rounded-md text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <KeyRound className="w-3 h-3" />
                  <span>Portal Login</span>
                  <ChevronDown className="w-3 h-3" />
                </button>

                {showPortalDropdown && (
                  <div className="absolute right-0 mt-1.5 w-48 bg-white text-slate-800 rounded-xl shadow-2xl border border-slate-200 p-1.5 z-50 text-xs animate-fade-in">
                    <button
                      onClick={() => {
                        setShowPortalDropdown(false);
                        openAuthModal('admin');
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-rose-50 hover:text-rose-700 flex items-center gap-2 cursor-pointer font-bold"
                    >
                      <Building2 className="w-3.5 h-3.5 text-rose-600" />
                      <span>Admin Control Panel</span>
                    </button>
                    <button
                      onClick={() => {
                        setShowPortalDropdown(false);
                        openAuthModal('provider');
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-amber-50 hover:text-amber-700 flex items-center gap-2 cursor-pointer font-bold"
                    >
                      <Wrench className="w-3.5 h-3.5 text-amber-600" />
                      <span>Vendor / Tech Desk</span>
                    </button>
                    <button
                      onClick={() => {
                        setShowPortalDropdown(false);
                        openAuthModal('customer');
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2 cursor-pointer font-bold"
                    >
                      <User className="w-3.5 h-3.5 text-blue-600" />
                      <span>Customer Portal Login</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Bar with Logo & Customer Navigation */}
      <div className="w-full px-4 sm:px-6 lg:px-4">
        <div className="flex min-h-24 flex-wrap items-center justify-between gap-3 py-3">
          {/* Official KlickKar wide logo: larger, legible and aligned to the left edge. */}
          <button
            type="button"
            onClick={() => handleNavClick('home')}
            className="flex min-w-0 shrink-0 items-center cursor-pointer select-none text-left"
            aria-label="KlickKar home"
          >
            <img
              src={ASSETS.logoWide}
              alt="KlickKar"
              className="h-16 sm:h-20 w-auto max-w-[320px] object-contain object-left"
            />
          </button>

          {/* Customer Interface Navigation follows the approved KlickKar information architecture. */}
          <nav aria-label="Main navigation" className="hidden">
            {navItems.map((item) => {
              const categories = categoryGroups[item.id];
              const active = activeNav === item.id || (item.id === 'services' && activeNav.startsWith('service:'));
              return (
                <div key={item.id} className="relative">
                  <div className="flex items-center">
                    <button
                      type="button"
                      onClick={() => { handleNavClick(item.id); setOpenCategoryDropdown(null); }}
                      aria-current={active ? 'page' : undefined}
                      className={`text-xs xl:text-sm font-semibold transition-all px-2 xl:px-2.5 py-1.5 rounded-lg whitespace-nowrap cursor-pointer ${
                        active ? 'text-blue-700 bg-blue-50 font-bold border-b-2 border-blue-600' : 'text-slate-700 hover:text-blue-600 hover:bg-slate-50'
                      }`}
                    >{item.label}</button>
                    {categories && !sidebarCollapsed && (
                      <button
                        type="button"
                        aria-label={`Show ${item.label} categories`}
                        aria-haspopup="true"
                        aria-controls={`desktop-category-menu-${item.id}`}
                        aria-expanded={openCategoryDropdown === item.id}
                        onClick={() => setOpenCategoryDropdown(openCategoryDropdown === item.id ? null : item.id)}
                        className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
                      >
                        <ChevronDown className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {categories && openCategoryDropdown === item.id && (
                    <div
                      id={`desktop-category-menu-${item.id}`}
                      className="absolute left-0 top-full z-[70] mt-2 min-w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-xl"
                    >
                      {categories.map((category) => (
                        <button key={category} type="button" onClick={() => handleCategoryClick(item.id, category)}
                          className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700">{category}</button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          {/* Large site-wide search sits directly beside the primary booking CTA on desktop. */}
          <div className="order-3 w-full min-w-0 md:order-none md:flex-1 md:px-2 lg:px-4">
            <div className="relative mx-auto w-full max-w-5xl rounded-2xl bg-gradient-to-r from-blue-700 via-blue-600 to-cyan-500 p-[2px] shadow-md shadow-blue-900/10">
          <label htmlFor="klickkar-site-search" className="sr-only">Search services and categories</label>
          <div className="flex items-center gap-3 rounded-[14px] bg-white px-4 sm:px-5 focus-within:ring-2 focus-within:ring-cyan-200">
            <Search className="h-6 w-6 shrink-0 text-blue-600" aria-hidden="true" />
            <input
              id="klickkar-site-search"
              type="search"
              value={searchQuery}
              onChange={(event) => { setSearchQuery(event.target.value); setShowSearchResults(true); }}
              onFocus={() => setShowSearchResults(true)}
              onKeyDown={(event) => { if (event.key === 'Escape') setShowSearchResults(false); }}
              placeholder="Search services, categories or property..."
              autoComplete="off"
              className="h-14 min-w-0 flex-1 bg-transparent text-base font-medium text-slate-800 outline-none placeholder:text-slate-400 sm:text-lg"
              aria-controls="klickkar-search-results"
              aria-expanded={showSearchResults && searchQuery.trim().length > 0}
            />
            {searchQuery && <button type="button" onClick={() => { setSearchQuery(''); setShowSearchResults(false); }} className="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Clear search"><X className="h-4 w-4" /></button>}
          </div>
          {showSearchResults && searchQuery.trim().length > 0 && (() => {
            const term = searchQuery.trim().toLowerCase();
            const sectionMatches = navItems.filter((item) => item.label.toLowerCase().includes(term)).slice(0, 5);
            const categoryMatches = Object.entries(categoryGroups).flatMap(([parentId, categories]) =>
              categories
                .filter((category) => category.toLowerCase().includes(term))
                .map((category) => ({ parentId, category }))
            ).slice(0, 6);
            const serviceMatches = services.filter((service) => service.published !== false && (service.name.toLowerCase().includes(term) || service.category.toLowerCase().includes(term))).slice(0, 5);
            const publishedServiceNames = new Set(services.filter((service) => service.published !== false).map((service) => service.name.trim().toLowerCase()));
            const subcategoryMatches = Object.entries(serviceSubcategories).flatMap(([category, children]) => {
              const parentId = Object.entries(categoryGroups).find(([, categories]) => categories.includes(category))?.[0] || 'services';
              return children
                .filter((child) => child.toLowerCase().includes(term) && !publishedServiceNames.has(child.trim().toLowerCase()))
                .map((child) => ({ parentId, category, child }));
            }).slice(0, 8);
            const hasMatches = sectionMatches.length > 0 || categoryMatches.length > 0 || serviceMatches.length > 0 || subcategoryMatches.length > 0;
            return (
              <div id="klickkar-search-results" role="region" aria-label="Search suggestions" aria-live="polite" aria-atomic="true" className="absolute inset-x-0 top-full z-[60] mt-2 max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                {sectionMatches.map((item) => (
                  <button key={item.id} type="button"  onClick={() => { handleNavClick(item.id); setSearchQuery(''); setShowSearchResults(false); }} className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700">
                    <span>{item.label}</span><span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Section</span>
                  </button>
                ))}
                {categoryMatches.map(({ parentId, category }) => (
                  <button key={`${parentId}-${category}`} type="button"  onClick={() => { handleCategoryClick(parentId, category); setSearchQuery(''); setShowSearchResults(false); }} className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-blue-50 hover:text-blue-700">
                    <span className="min-w-0"><span className="block truncate font-semibold">{category}</span><span className="block text-xs text-slate-500">{navItems.find((item) => item.id === parentId)?.label || 'Category'}</span></span><span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-slate-400">Category</span>
                  </button>
                ))}
                {serviceMatches.map((service) => (
                  <button key={service.id} type="button"  onClick={() => { window.history.pushState(null, '', `#service/${encodeURIComponent(service.id)}`); window.dispatchEvent(new Event('hashchange')); setActiveNav(`service:${service.id}`); setSearchQuery(''); setShowSearchResults(false); setMobileMenuOpen(false); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-blue-50 hover:text-blue-700">
                    <span className="min-w-0"><span className="block truncate font-semibold">{service.name}</span><span className="block text-xs text-slate-500">{service.category}</span></span><span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-slate-400">Service</span>
                  </button>
                ))}
                {subcategoryMatches.map(({ parentId, category, child }) => (
                  <button key={`${parentId}-${category}-${child}`} type="button" onClick={() => { handleCategoryClick(parentId, category, child); setSearchQuery(''); setShowSearchResults(false); }} className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-blue-50 hover:text-blue-700">
                    <span className="min-w-0"><span className="block truncate font-semibold">{child}</span><span className="block text-xs text-slate-500">{category}</span></span><span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-slate-400">Menu item</span>
                  </button>
                ))}
                {!hasMatches && <p className="px-3 py-4 text-center text-sm text-slate-500">No matching published services or sections. Try another keyword.</p>}
              </div>
            );
          })()}
        </div>
      </div>

          {/* Right Action: Instant Booking Button */}
          <div className="hidden md:flex items-center shrink-0 gap-2">
            <button
              onClick={() => setIsBookingModalOpen(true)}
              className="bg-gradient-to-r from-blue-700 to-blue-600 hover:from-blue-800 hover:to-blue-700 text-white px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold shadow-md shadow-blue-900/15 hover:shadow-lg transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Calendar className="w-4 h-4" />
              <span>Book / Get Quote</span>
            </button>
          </div>

          {/* Mobile hamburger */}
          <div className="flex lg:hidden items-center gap-2">
            <button
              ref={mobileMenuToggleRef}
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              aria-controls="klickkar-primary-sidebar"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

se if (parentId === 'klickkar-property') {
      const propertyCategories: Record<string, string> = {
        residential: 'Residential Property',
        commercial: 'Commercial Property',
        industrial: 'Industrial Property',
        'farm house': 'Farm House',
        agricultural: 'Agricultural Property',
      };
      const propertyCategory = propertyCategories[normalized];
      if (propertyCategory) {
        window.history.pushState(null, '', `#property-category/${encodeURIComponent(propertyCategory)}`);
        setActiveNav('klickkar-property');
      } else {
        handleNavClick(parentId);
      }
    } else {
      handleNavClick(parentId);
    }

    // pushState does not emit hashchange; notify already-mounted category views.
    window.dispatchEvent(new Event('hashchange'));
    setOpenCategoryDropdown(null);
    setMobileMenuOpen(false);
    if (mobileMenuOpen) mobileMenuToggleRef.current?.focus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleTrackOrCustomerPortal = () => {
    if (currentUser) {
      if (currentUser.role === 'customer') {
        setActiveNav('customer-portal');
      } else {
        setActiveNav('portal');
      }
    } else {
      openAuthModal('customer');
    }
  };

  return (
    <>
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-xs">
      {/* Lightweight announcement strip: service scope, not a temporary price promotion. */}
      <div role="note" aria-label="KlickKar service announcement" className="bg-blue-700 px-3 py-2 text-center text-[11px] font-semibold tracking-wide text-white sm:text-xs">
        <span className="hidden sm:inline">KlickKar — </span>Fabrication <span aria-hidden="true">•</span> Automation <span aria-hidden="true">•</span> Home Services <span aria-hidden="true">•</span> Property Solutions
      </div>

      {/* Top corporate & auth banner */}
      <div className="bg-slate-900 text-slate-300 text-xs py-1.5 px-4 hidden md:block">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5 text-slate-200">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-400" />
              <span>Mitaksh Infra (OPC) Pvt Ltd</span>
              <span className="text-slate-500">|</span>
              <span className="font-mono text-slate-300">GSTIN: {settings.gstin}</span>
            </span>
            <span className="hidden xl:inline text-slate-400">
              Registered Office: Noida, Uttar Pradesh
            </span>
          </div>

          <div className="flex items-center gap-3">
            {/* Customer Tracking Shortcut */}
            <button
              onClick={handleTrackOrCustomerPortal}
              className="text-sky-300 hover:text-white font-medium flex items-center gap-1 cursor-pointer transition-colors"
              title="Track existing booking, quotation or GST invoice"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Track Orders / GST Invoices</span>
            </button>

            <span className="text-slate-700">|</span>

            {/* Telegram Shortcut */}
            <button
              onClick={() => setIsTelegramModalOpen(true)}
              className="flex items-center gap-1 text-sky-400 hover:text-sky-300 font-medium cursor-pointer transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Enquiry Assistant</span>
            </button>

            <span className="text-slate-700">|</span>

            {/* Phone */}
            <a
              href={`tel:${settings.phone.replace(/\s+/g, '')}`}
              className="flex items-center gap-1 text-amber-300 hover:text-amber-200 font-semibold transition-colors"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>{settings.phone}</span>
            </a>

            <span className="text-slate-700">|</span>

            {/* Authenticated User Session or Login Triggers */}
            {currentUser ? (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    if (currentUser.role === 'customer') {
                      setActiveNav('customer-portal');
                    } else {
                      setActiveNav('portal');
                    }
                  }}
                  className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-all border ${
                    currentUser.role === 'admin'
                      ? 'bg-rose-950 text-rose-300 border-rose-800 hover:bg-rose-900'
                      : currentUser.role === 'provider'
                      ? 'bg-amber-950 text-amber-300 border-amber-800 hover:bg-amber-900'
                      : 'bg-blue-950 text-blue-300 border-blue-800 hover:bg-blue-900'
                  }`}
                  title={`Logged in as ${currentUser.name}`}
                >
                  {currentUser.role === 'admin' && <Building2 className="w-3 h-3 text-rose-400" />}
                  {currentUser.role === 'provider' && <Wrench className="w-3 h-3 text-amber-400" />}
                  {currentUser.role === 'customer' && <User className="w-3 h-3 text-blue-400" />}
                  <span className="max-w-[120px] truncate">{currentUser.name}</span>
                  <span className="text-[10px] opacity-75 uppercase">
                    ({currentUser.role === 'provider' ? 'Vendor' : currentUser.role})
                  </span>
                </button>

                <button
                  onClick={() => {
                    void logout().catch((error) => {
                      window.alert(error instanceof Error ? error.message : 'Logout failed. Please try again.');
                    });
                  }}
                  className="text-slate-400 hover:text-rose-400 text-[11px] flex items-center gap-1 cursor-pointer transition-colors"
                  title="Log out of current session"
                >
                  <LogOut className="w-3 h-3" />
                  <span>Logout</span>
                </button>
              </div>
            ) : (
              <div className="relative">
                <button
                  onClick={() => setShowPortalDropdown(!showPortalDropdown)}
                  className="bg-blue-700 hover:bg-blue-600 text-white px-2.5 py-0.5 rounded-md text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <KeyRound className="w-3 h-3" />
                  <span>Portal Login</span>
                  <ChevronDown className="w-3 h-3" />
                </button>

                {showPortalDropdown && (
                  <div className="absolute right-0 mt-1.5 w-48 bg-white text-slate-800 rounded-xl shadow-2xl border border-slate-200 p-1.5 z-50 text-xs animate-fade-in">
                    <button
                      onClick={() => {
                        setShowPortalDropdown(false);
                        openAuthModal('admin');
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-rose-50 hover:text-rose-700 flex items-center gap-2 cursor-pointer font-bold"
                    >
                      <Building2 className="w-3.5 h-3.5 text-rose-600" />
                      <span>Admin Control Panel</span>
                    </button>
                    <button
                      onClick={() => {
                        setShowPortalDropdown(false);
                        openAuthModal('provider');
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-amber-50 hover:text-amber-700 flex items-center gap-2 cursor-pointer font-bold"
                    >
                      <Wrench className="w-3.5 h-3.5 text-amber-600" />
                      <span>Vendor / Tech Desk</span>
                    </button>
                    <button
                      onClick={() => {
                        setShowPortalDropdown(false);
                        openAuthModal('customer');
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2 cursor-pointer font-bold"
                    >
                      <User className="w-3.5 h-3.5 text-blue-600" />
                      <span>Customer Portal Login</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Bar with Logo & Customer Navigation */}
      <div className="w-full px-4 sm:px-6 lg:px-4">
        <div className="flex h-24 items-center justify-between gap-4">
          {/* Official KlickKar wide logo: larger, legible and aligned to the left edge. */}
          <button
            type="button"
            onClick={() => handleNavClick('home')}
            className="flex min-w-0 shrink-0 items-center cursor-pointer select-none text-left"
            aria-label="KlickKar home"
          >
            <img
              src={ASSETS.logoWide}
              alt="KlickKar"
              className="h-16 sm:h-20 w-auto max-w-[320px] object-contain object-left"
            />
          </button>

          {/* Customer Interface Navigation follows the approved KlickKar information architecture. */}
          <nav aria-label="Main navigation" className="hidden">
            {navItems.map((item) => {
              const categories = categoryGroups[item.id];
              const active = activeNav === item.id || (item.id === 'services' && activeNav.startsWith('service:'));
              return (
                <div key={item.id} className="relative">
                  <div className="flex items-center">
                    <button
                      type="button"
                      onClick={() => { handleNavClick(item.id); setOpenCategoryDropdown(null); }}
                      aria-current={active ? 'page' : undefined}
                      className={`text-xs xl:text-sm font-semibold transition-all px-2 xl:px-2.5 py-1.5 rounded-lg whitespace-nowrap cursor-pointer ${
                        active ? 'text-blue-700 bg-blue-50 font-bold border-b-2 border-blue-600' : 'text-slate-700 hover:text-blue-600 hover:bg-slate-50'
                      }`}
                    >{item.label}</button>
                    {categories && !sidebarCollapsed && (
                      <button
                        type="button"
                        aria-label={`Show ${item.label} categories`}
                        aria-haspopup="true"
                        aria-controls={`desktop-category-menu-${item.id}`}
                        aria-expanded={openCategoryDropdown === item.id}
                        onClick={() => setOpenCategoryDropdown(openCategoryDropdown === item.id ? null : item.id)}
                        className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
                      >
                        <ChevronDown className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {categories && openCategoryDropdown === item.id && (
                    <div
                      id={`desktop-category-menu-${item.id}`}
                      className="absolute left-0 top-full z-[70] mt-2 min-w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-xl"
                    >
                      {categories.map((category) => (
                        <button key={category} type="button" onClick={() => handleCategoryClick(item.id, category)}
                          className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700">{category}</button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          {/* Right Action: Instant Booking Button */}
          <div className="hidden md:flex items-center shrink-0 gap-2">
            <button
              onClick={() => setIsBookingModalOpen(true)}
              className="bg-gradient-to-r from-blue-700 to-blue-600 hover:from-blue-800 hover:to-blue-700 text-white px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold shadow-md shadow-blue-900/15 hover:shadow-lg transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Calendar className="w-4 h-4" />
              <span>Book / Get Quote</span>
            </button>
          </div>

          {/* Mobile hamburger */}
          <div className="flex lg:hidden items-center gap-2">
            <button
              ref={mobileMenuToggleRef}
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              aria-controls="klickkar-primary-sidebar"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Quick search across main sections and published service entries. */}
      <div className="border-t border-blue-100 bg-gradient-to-r from-blue-50 via-slate-50 to-cyan-50 px-3 py-2.5 sm:px-6">
        <div className="relative mx-auto max-w-3xl rounded-2xl bg-gradient-to-r from-blue-700 via-blue-600 to-cyan-500 p-[2px] shadow-md shadow-blue-900/10">
          <label htmlFor="klickkar-site-search" className="sr-only">Search services and categories</label>
          <div className="flex items-center gap-2 rounded-[14px] bg-white px-3.5 focus-within:ring-2 focus-within:ring-cyan-200">
            <Search className="h-5 w-5 shrink-0 text-blue-600" aria-hidden="true" />
            <input
              id="klickkar-site-search"
              type="search"
              value={searchQuery}
              onChange={(event) => { setSearchQuery(event.target.value); setShowSearchResults(true); }}
              onFocus={() => setShowSearchResults(true)}
              onKeyDown={(event) => { if (event.key === 'Escape') setShowSearchResults(false); }}
              placeholder="Search services, categories or property..."
              autoComplete="off"
              className="h-11 min-w-0 flex-1 bg-transparent text-sm font-medium text-slate-800 outline-none placeholder:text-slate-400"
              aria-controls="klickkar-search-results"
              aria-expanded={showSearchResults && searchQuery.trim().length > 0}
            />
            {searchQuery && <button type="button" onClick={() => { setSearchQuery(''); setShowSearchResults(false); }} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Clear search"><X className="h-4 w-4" /></button>}
          </div>
          {showSearchResults && searchQuery.trim().length > 0 && (() => {
            const term = searchQuery.trim().toLowerCase();
            const sectionMatches = navItems.filter((item) => item.label.toLowerCase().includes(term)).slice(0, 5);
            const categoryMatches = Object.entries(categoryGroups).flatMap(([parentId, categories]) =>
              categories
                .filter((category) => category.toLowerCase().includes(term))
                .map((category) => ({ parentId, category }))
            ).slice(0, 6);
            const serviceMatches = services.filter((service) => service.published !== false && (service.name.toLowerCase().includes(term) || service.category.toLowerCase().includes(term))).slice(0, 5);
            const publishedServiceNames = new Set(services.filter((service) => service.published !== false).map((service) => service.name.trim().toLowerCase()));
            const subcategoryMatches = Object.entries(serviceSubcategories).flatMap(([category, children]) => {
              const parentId = Object.entries(categoryGroups).find(([, categories]) => categories.includes(category))?.[0] || 'services';
              return children
                .filter((child) => child.toLowerCase().includes(term) && !publishedServiceNames.has(child.trim().toLowerCase()))
                .map((child) => ({ parentId, category, child }));
            }).slice(0, 8);
            const hasMatches = sectionMatches.length > 0 || categoryMatches.length > 0 || serviceMatches.length > 0 || subcategoryMatches.length > 0;
            return (
              <div id="klickkar-search-results" role="region" aria-label="Search suggestions" aria-live="polite" aria-atomic="true" className="absolute inset-x-0 top-full z-[60] mt-2 max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                {sectionMatches.map((item) => (
                  <button key={item.id} type="button"  onClick={() => { handleNavClick(item.id); setSearchQuery(''); setShowSearchResults(false); }} className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700">
                    <span>{item.label}</span><span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Section</span>
                  </button>
                ))}
                {categoryMatches.map(({ parentId, category }) => (
                  <button key={`${parentId}-${category}`} type="button"  onClick={() => { handleCategoryClick(parentId, category); setSearchQuery(''); setShowSearchResults(false); }} className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-blue-50 hover:text-blue-700">
                    <span className="min-w-0"><span className="block truncate font-semibold">{category}</span><span className="block text-xs text-slate-500">{navItems.find((item) => item.id === parentId)?.label || 'Category'}</span></span><span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-slate-400">Category</span>
                  </button>
                ))}
                {serviceMatches.map((service) => (
                  <button key={service.id} type="button"  onClick={() => { window.history.pushState(null, '', `#service/${encodeURIComponent(service.id)}`); window.dispatchEvent(new Event('hashchange')); setActiveNav(`service:${service.id}`); setSearchQuery(''); setShowSearchResults(false); setMobileMenuOpen(false); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-blue-50 hover:text-blue-700">
                    <span className="min-w-0"><span className="block truncate font-semibold">{service.name}</span><span className="block text-xs text-slate-500">{service.category}</span></span><span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-slate-400">Service</span>
                  </button>
                ))}
                {subcategoryMatches.map(({ parentId, category, child }) => (
                  <button key={`${parentId}-${category}-${child}`} type="button" onClick={() => { handleCategoryClick(parentId, category, child); setSearchQuery(''); setShowSearchResults(false); }} className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-blue-50 hover:text-blue-700">
                    <span className="min-w-0"><span className="block truncate font-semibold">{child}</span><span className="block text-xs text-slate-500">{category}</span></span><span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-slate-400">Menu item</span>
                  </button>
                ))}
                {!hasMatches && <p className="px-3 py-4 text-center text-sm text-slate-500">No matching published services or sections. Try another keyword.</p>}
              </div>
            );
          })()}
        </div>
      </div>

      {/* Mobile Drawer Menu */}
      <div
        id="klickkar-mobile-navigation"
        role="navigation"
        aria-label="Mobile primary navigation"
        hidden={true}
        className="lg:hidden border-t border-slate-200 bg-white px-4 pt-3 pb-6 shadow-xl space-y-2 max-h-[80vh] overflow-y-auto"
      >
          {/* User Status in Mobile */}
          {currentUser ? (
            <div className="bg-slate-100 p-3 rounded-xl flex items-center justify-between mb-2">
              <div>
                <div className="text-xs font-bold text-slate-900">{currentUser.name}</div>
                <div className="text-[10px] text-slate-500 uppercase">{currentUser.role} Account</div>
              </div>
              <button
                onClick={() => {
                  void logout().then(() => setMobileMenuOpen(false)).catch((error) => {
                    window.alert(error instanceof Error ? error.message : 'Logout failed. Please try again.');
                  });
                }}
                className="text-xs text-rose-600 font-bold flex items-center gap-1"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Logout</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2 mb-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  openAuthModal('customer');
                }}
                className="min-h-10 bg-blue-50 text-blue-700 text-[11px] sm:text-xs font-bold px-2 py-2 rounded-lg text-center"
              >
                Customer Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  openAuthModal('provider');
                }}
                className="min-h-10 bg-amber-50 text-amber-800 text-[11px] sm:text-xs font-bold px-2 py-2 rounded-lg text-center"
              >
                Vendor Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  openAuthModal('admin');
                }}
                className="min-h-10 bg-rose-50 text-rose-700 text-[11px] sm:text-xs font-bold px-2 py-2 rounded-lg text-center"
              >
                Admin Login
              </button>
            </div>
          )}

          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
            Navigation Menu (Information & Booking):
          </div>

          <div className="space-y-1">
            {navItems.map((item) => (
              <div key={item.id} className="space-y-1">
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => handleNavClick(item.id)}
                    aria-current={activeNav === item.id || (item.id === 'services' && activeNav.startsWith('service:')) ? 'page' : undefined}
                    className={`min-h-10 flex-1 rounded-lg px-3 py-2.5 text-left text-xs font-semibold ${
                      activeNav === item.id || (item.id === 'services' && activeNav.startsWith('service:')) ? 'bg-blue-600 text-white font-bold' : 'text-slate-800 hover:bg-slate-50'
                    }`}>{item.label}</button>
                  {categoryGroups[item.id] && (
                    <details className="group min-w-10">
                      <summary aria-label={`Show ${item.label} categories`} className="flex min-h-10 cursor-pointer list-none items-center justify-center rounded-lg px-3 text-slate-600 hover:bg-slate-100">
                        <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
                      </summary>
                      <div className="ml-3 border-l-2 border-blue-100 py-1 pl-2">
                        {categoryGroups[item.id].map((category) => (
                          serviceSubcategories[category] ? (
                            <details key={category} className="group/mobile-subcategory">
                              <summary className="flex cursor-pointer list-none items-center justify-between rounded-md px-3 py-2 text-xs font-semibold text-slate-700">
                                {category}<ChevronDown className="h-3 w-3 transition-transform group-open/mobile-subcategory:rotate-180" />
                              </summary>
                              <div className="ml-2 border-l border-slate-200 pl-2">
                                {serviceSubcategories[category].map((child) => (
                                  <button key={child} type="button" onClick={() => handleCategoryClick(item.id, category, child)}
                                    className="block w-full rounded-md px-3 py-2 text-left text-[11px] text-slate-600 hover:bg-blue-50 hover:text-blue-700">{child}</button>
                                ))}
                              </div>
                            </details>
                          ) : (
                            <button key={category} type="button" onClick={() => handleCategoryClick(item.id, category)}
                              className="block w-full rounded-md px-3 py-2 text-left text-xs text-slate-600 hover:bg-blue-50 hover:text-blue-700">{category}</button>
                          )
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-2">
            <button
              onClick={() => {
                setMobileMenuOpen(false);
                handleTrackOrCustomerPortal();
              }}
              className="w-full bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold py-2.5 rounded-xl text-xs text-center cursor-pointer flex items-center justify-center gap-2"
            >
              <FileText className="w-4 h-4 text-blue-600" />
              <span>Track Orders & GST Invoices</span>
            </button>

            <button
              onClick={() => {
                setIsBookingModalOpen(true);
                setMobileMenuOpen(false);
              }}
              className="w-full bg-blue-600 text-white font-bold py-2.5 rounded-xl text-xs text-center shadow-xs cursor-pointer flex items-center justify-center gap-2"
            >
              <Calendar className="w-4 h-4" />
              <span>Book Service / Request Quotation</span>
            </button>
          </div>

          <div className="pt-2 text-center text-[11px] text-slate-500">
            Helpline: <a href={`tel:${settings.phone.replace(/\s+/g, '')}`} className="font-bold text-blue-600">{settings.phone}</a>
          </div>
        </div>

    </header>
      {/* Responsive left sidebar: mobile drawer + collapsible desktop rail. */}
      {activeNav !== 'portal' && activeNav !== 'customer-portal' && (
        <>
        {mobileMenuOpen && <button type="button" aria-label="Close navigation overlay" onClick={() => setMobileMenuOpen(false)} className="fixed inset-0 z-[65] bg-slate-950/55 backdrop-blur-[1px] lg:hidden" />}
        <aside
          id="klickkar-primary-sidebar"
          aria-label="Primary sidebar navigation"
          className={"fixed left-0 top-0 z-[70] flex h-dvh w-64 flex-col max-w-[88vw] overflow-y-auto overscroll-contain border-r border-slate-800 bg-slate-950 px-3 py-5 shadow-[8px_0_24px_rgba(15,23,42,0.22)] transition-[width,transform] duration-200 " + (sidebarCollapsed ? "lg:w-20 " : "lg:w-64 ") + (mobileMenuOpen ? "translate-x-0 " : "-translate-x-full lg:translate-x-0 ") + "lg:top-[13.5rem] lg:z-30 lg:h-[calc(100dvh-13.5rem)]"}
        >
          <div className={"mb-4 rounded-xl border border-slate-800 bg-slate-900 px-3 py-3 " + (sidebarCollapsed ? "lg:flex lg:justify-center lg:px-1" : "")}>
            <div className="flex items-center gap-2">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white p-1.5" title="KlickKar">
                <img src={ASSETS.logoWide} alt="KlickKar" className="max-h-full max-w-full object-contain" />
              </span>
              <div className={sidebarCollapsed ? "lg:hidden" : ""}>
                <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-sky-300">Explore KlickKar</div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">Services, solutions & property</p>
              </div>
            </div>
          </div>
          <div className={"mb-3 " + (sidebarCollapsed ? "lg:hidden" : "")}>
            <label htmlFor="klickkar-sidebar-search" className="sr-only">Search sidebar navigation</label>
            <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-slate-400 focus-within:border-sky-500 focus-within:ring-2 focus-within:ring-sky-500/20">
              <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
              <input id="klickkar-sidebar-search" type="search" value={sidebarSearchQuery} onChange={(event) => setSidebarSearchQuery(event.target.value)} placeholder="Search menu..." className="min-w-0 w-full bg-transparent text-xs text-white outline-none placeholder:text-slate-500" />
            </div>
          </div>
          <nav aria-label="Sidebar navigation" className="min-w-0 flex-1 space-y-1">
            {sidebarFilteredNavItems.map((item) => {
              const allCategories = categoryGroups[item.id] || [];
              const searchTerm = sidebarSearchQuery.trim().toLowerCase();
              const categories = searchTerm
                ? allCategories.filter((category) =>
                    category.toLowerCase().includes(searchTerm) ||
                    (serviceSubcategories[category] || []).some((child) => child.toLowerCase().includes(searchTerm))
                  )
                : allCategories;
              const active = activeNav === item.id || (item.id === 'services' && activeNav.startsWith('service:'));
              const expanded = Boolean(searchTerm) || openCategoryDropdown === item.id;
              const Icon = item.id === 'home' ? Home : item.id === 'about' ? Info : item.id === 'prefabrication' ? Factory : item.id === 'fabrication' ? Hammer : item.id === 'automation' ? Cog : item.id === 'security' ? ShieldCheck : item.id === 'services' ? BriefcaseBusiness : item.id === 'klickkar-property' ? Building : PhoneCall;
              return (
                <div key={item.id} className="w-full min-w-0">
                  <div className={'flex w-full min-w-0 items-center gap-1 rounded-xl transition-colors ' + (active ? 'bg-blue-600 shadow-sm shadow-blue-950/30' : 'hover:bg-slate-900')}>
                    <button
                      type="button"
                      onClick={() => handleNavClick(item.id)}
                      aria-current={active ? 'page' : undefined}
                      title={sidebarCollapsed ? item.label : undefined}
                      className={"flex min-h-11 min-w-0 flex-1 items-center rounded-xl py-2.5 text-left text-[13px] font-semibold text-slate-200 " + (sidebarCollapsed ? "lg:justify-center lg:px-1" : "gap-3 px-3")}
                    >
                      <Icon className={'h-[17px] w-[17px] shrink-0 ' + (active ? 'text-white' : 'text-sky-400')} aria-hidden="true" />
                      <span className={"min-w-0 flex-1 truncate " + (sidebarCollapsed ? "lg:hidden" : "")}>{item.label}</span>
                    </button>
                    {categories.length > 0 && !sidebarCollapsed && (
                      <button
                        type="button"
                        aria-label={(expanded ? 'Collapse ' : 'Expand ') + item.label + ' categories'}
                        aria-expanded={expanded}
                        onClick={() => setOpenCategoryDropdown(expanded ? null : item.id)}
                        className={'mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ' + (active ? 'text-white hover:bg-blue-500' : 'text-slate-400 hover:bg-slate-800 hover:text-white')}
                      >
                        <ChevronDown className={'h-4 w-4 transition-transform duration-200 ' + (expanded ? 'rotate-180' : '')} />
                      </button>
                    )}
                  </div>
                  {categories.length > 0 && expanded && !sidebarCollapsed && (
                    <div className="mt-1.5 w-full min-w-0 rounded-xl border border-slate-800 bg-slate-900/90 p-2">
                      <div className="mb-1 px-2.5 text-[9px] font-bold uppercase tracking-[0.14em] text-slate-500">{item.label} categories</div>
                      <div className="w-full space-y-0.5 border-l-2 border-blue-500/70 pl-2">
                        {categories.map((category) => (
                          serviceSubcategories[category] ? (
                            <details key={category} open={Boolean(searchTerm && !category.toLowerCase().includes(searchTerm))} className="group/subcategory w-full min-w-0">
                              <summary className="flex min-h-9 w-full cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white">
                                <span className="min-w-0">{category}</span>
                                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-sky-400 transition-transform duration-200 group-open/subcategory:rotate-180" />
                              </summary>
                              <div className="ml-2 mt-1 w-[calc(100%-0.5rem)] border-l border-slate-700 pl-2">
                                {serviceSubcategories[category].filter((child) => !searchTerm || category.toLowerCase().includes(searchTerm) || child.toLowerCase().includes(searchTerm)).map((child) => (
                                  <button key={child} type="button" onClick={() => handleCategoryClick(item.id, category, child)}
                                    className="block w-full rounded-md px-2.5 py-2 text-left text-[11px] leading-snug text-slate-400 transition-colors hover:bg-blue-950 hover:text-sky-300">{child}</button>
                                ))}
                              </div>
                            </details>
                          ) : (
                            <button key={category} type="button" onClick={() => handleCategoryClick(item.id, category)}
                              className="block min-h-9 w-full rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-sky-300">{category}</button>
                          )
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
          <div className="mt-4 shrink-0 border-t border-slate-800 pt-3">
            <button type="button" onClick={handleTrackOrCustomerPortal} title={sidebarCollapsed ? (currentUser ? 'My Account' : 'Login / Register') : undefined} className={"flex min-h-10 w-full items-center rounded-lg py-2 text-left text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-900 " + (sidebarCollapsed ? "justify-center px-1" : "gap-3 px-3")}>
              <User className="h-4 w-4 shrink-0 text-sky-400" />{!sidebarCollapsed && (currentUser ? 'My Account' : 'Login / Register')}
            </button>
            <button type="button" onClick={() => { setIsBookingModalOpen(true); setMobileMenuOpen(false); }} title={sidebarCollapsed ? 'Book Now' : undefined} className={"mt-2 flex min-h-11 w-full items-center justify-center rounded-xl bg-blue-600 py-2.5 text-sm font-bold text-white shadow-sm shadow-blue-950/30 transition-colors hover:bg-blue-500 " + (sidebarCollapsed ? "px-1" : "gap-2 px-3")}>
              <Calendar className="h-4 w-4 shrink-0" />{!sidebarCollapsed && 'Book Now'}
            </button>
          </div>
        </aside>
        <button type="button" onClick={() => setSidebarCollapsed((value) => !value)} aria-label={sidebarCollapsed ? 'Expand sidebar navigation' : 'Collapse sidebar navigation'} aria-expanded={!sidebarCollapsed} title={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'} className={"fixed top-[14rem] z-40 hidden h-9 w-9 items-center justify-center rounded-full border border-slate-700 bg-slate-900 text-white shadow-lg transition-all hover:bg-blue-700 lg:flex " + (sidebarCollapsed ? "left-[4.25rem]" : "left-[15.25rem]")}>
          <ChevronDown className={"h-4 w-4 -rotate-90 transition-transform " + (sidebarCollapsed ? "rotate-90" : "")} />
        </button>
        </>
      )}

    </>
  );
};
