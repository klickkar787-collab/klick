import React, { lazy, Suspense } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { Hero } from './components/public/Hero';
import { ServicesSection } from './components/public/ServicesSection';
import { GallerySection } from './components/public/GallerySection';
import { HowItWorks } from './components/public/HowItWorks';
import { WhyChooseUs } from './components/public/WhyChooseUs';
import { ContactSection } from './components/public/ContactSection';
import { AboutSection } from './components/public/AboutSection';
import { TrustSection } from './components/public/TrustSection';
import { ServiceDetailView } from './components/public/ServiceDetailView';
import { PropertyPage } from './components/public/PropertyPage';
import { InfoPage } from './components/public/InfoPages';
import { WhatsAppWidget } from './components/common/WhatsAppWidget';
import { AIChatbotWidget } from './components/common/AIChatbotWidget';

const CustomerPortal = lazy(() => import('./components/customer/CustomerPortal').then((m) => ({ default: m.CustomerPortal })));
const ProviderPortal = lazy(() => import('./components/provider/ProviderPortal').then((m) => ({ default: m.ProviderPortal })));
const AdminDashboard = lazy(() => import('./components/admin/AdminDashboard').then((m) => ({ default: m.AdminDashboard })));
const TelegramBotModal = lazy(() => import('./components/common/TelegramBotModal').then((m) => ({ default: m.TelegramBotModal })));
const GSTInvoiceModal = lazy(() => import('./components/invoicing/GSTInvoiceModal').then((m) => ({ default: m.GSTInvoiceModal })));
const QuotationModal = lazy(() => import('./components/invoicing/QuotationModal').then((m) => ({ default: m.QuotationModal })));
const BookingModal = lazy(() => import('./components/public/BookingModal').then((m) => ({ default: m.BookingModal })));
const LoginModal = lazy(() => import('./components/auth/LoginModal').then((m) => ({ default: m.LoginModal })));
const PaymentModal = lazy(() => import('./components/payment/PaymentModal').then((m) => ({ default: m.PaymentModal })));
const ReceiptModal = lazy(() => import('./components/payment/ReceiptModal').then((m) => ({ default: m.ReceiptModal })));

const AppContent: React.FC = () => {
  const { activeNav, role, currentUser, setActiveNav, openAuthModal, setIsBookingModalOpen, isTelegramModalOpen, selectedInvoice, selectedQuotation, isBookingModalOpen, isAuthModalOpen, activePaymentModal, closePaymentModal, activeReceipt, setActiveReceipt } = useApp();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 pb-16 font-sans selection:bg-blue-600 selection:text-white md:pb-0">
      {/* Navigation: Strictly Home | About Us | Prefabrication | Fabrication | Automation | Security | Renovation | Construction | Maintenance | KlickKar Property | Contact us */}
      <Navbar />

      {/* Main Content routing based on activeNav */}
      <main className={`flex-1 ${activeNav !== 'portal' && activeNav !== 'customer-portal' ? 'lg:ml-64' : ''}`}>
        {activeNav === 'customer-portal' ? (
          <Suspense fallback={null}><CustomerPortal /></Suspense>
        ) : activeNav === 'portal' ? (
          role === 'admin' ? (
            <Suspense fallback={null}><AdminDashboard /></Suspense>
          ) : role === 'provider' ? (
            <Suspense fallback={null}><ProviderPortal /></Suspense>
          ) : (
            <Suspense fallback={null}><CustomerPortal /></Suspense>
          )
        ) : activeNav === 'about' ? (
          <>
            <AboutSection />
            <WhyChooseUs />
            <TrustSection />
            <ContactSection />
          </>
        ) : activeNav.startsWith('service:') ? (
          <ServiceDetailView categoryKey="services" serviceId={activeNav.slice('service:'.length)} />
        ) : activeNav === 'prefabrication' ? (
          <ServiceDetailView categoryKey="prefabrication" />
        ) : activeNav === 'fabrication' ? (
          <ServiceDetailView categoryKey="fabrication" />
        ) : activeNav === 'automation' ? (
          <ServiceDetailView categoryKey="automation" />
        ) : activeNav === 'security' ? (
          <ServiceDetailView categoryKey="security" />
        ) : activeNav.startsWith('services-category:') ? (
          <ServiceDetailView categoryKey={activeNav.slice('services-category:'.length)} />
        ) : activeNav === 'services' ? (
          <><ServicesSection /><HowItWorks /><ContactSection /></>
        ) : activeNav === 'renovation' ? (
          <ServiceDetailView categoryKey="renovation" />
        ) : activeNav === 'construction' ? (
          <ServiceDetailView categoryKey="construction" />
        ) : activeNav === 'maintenance' ? (
          <ServiceDetailView categoryKey="maintenance" />
        ) : activeNav === 'klickkar-property' ? (
          <PropertyPage />
        ) : activeNav === 'contact' ? (
          <>
            <ContactSection />
            <WhyChooseUs />
          </>
        ) : activeNav === 'faq' ? (
          <InfoPage page="faq" />
        ) : activeNav === 'blog' ? (
          <InfoPage page="blog" />
        ) : activeNav === 'terms' ? (
          <InfoPage page="terms" />
        ) : activeNav === 'privacy' ? (
          <InfoPage page="privacy" />
        ) : activeNav === 'partner-agreement' ? (
          <InfoPage page="partner-agreement" />
        ) : activeNav === 'disclaimers' ? (
          <InfoPage page="disclaimers" />
        ) : activeNav === 'subscription-plans' ? (
          <InfoPage page="subscription-plans" />
        ) : (
          /* Default: Home View */
          <>
            <Hero />
            <ServicesSection />
            <GallerySection />
            <HowItWorks />
            <WhyChooseUs />
            <AboutSection />
            <TrustSection />
            <ContactSection />
          </>
        )}
      </main>

      {/* Mobile sticky conversion actions; hidden inside authenticated portals. */}
      {activeNav !== 'portal' && activeNav !== 'customer-portal' && (
        <div className="fixed inset-x-0 bottom-0 z-[80] grid grid-cols-2 gap-2 border-t border-slate-200 bg-white/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(15,23,42,0.10)] backdrop-blur md:hidden">
          <button
            type="button"
            onClick={() => currentUser ? setActiveNav(currentUser.role === 'customer' ? 'customer-portal' : 'portal') : openAuthModal('customer')}
            aria-label={currentUser ? 'Open your account portal' : 'Log in to your customer account'}
            className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
          >
            {currentUser ? 'My Account' : 'Login'}
          </button>
          <button
            type="button"
            onClick={() => setIsBookingModalOpen(true)}
            aria-label="Book a service or request a quotation"
            className="min-h-11 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
          >
            Book Now
          </button>
        </div>
      )}

      {/* Corporate Statutory Footer */}
      <Footer />

      {/* Modals & Floating Widgets */}
      <WhatsAppWidget />
      <AIChatbotWidget />
      {isTelegramModalOpen && <Suspense fallback={null}><TelegramBotModal /></Suspense>}
      {selectedInvoice && <Suspense fallback={null}><GSTInvoiceModal /></Suspense>}
      {selectedQuotation && <Suspense fallback={null}><QuotationModal /></Suspense>}
      {isBookingModalOpen && <Suspense fallback={null}><BookingModal /></Suspense>}
      {isAuthModalOpen && <Suspense fallback={null}><LoginModal /></Suspense>}
      {activePaymentModal?.isOpen && <Suspense fallback={null}><PaymentModal /></Suspense>}
      {activeReceipt && <Suspense fallback={null}><ReceiptModal receipt={activeReceipt} onClose={() => setActiveReceipt(null)} /></Suspense>}
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}
