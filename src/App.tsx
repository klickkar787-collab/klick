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

const AppContent: React.FC = () => {
  const { activeNav, role, isTelegramModalOpen, selectedInvoice, selectedQuotation, isBookingModalOpen, isAuthModalOpen } = useApp();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 font-sans selection:bg-blue-600 selection:text-white">
      {/* Navigation: Strictly Home | About Us | Prefabrication | Fabrication | Automation | Security | Renovation | Construction | Maintenance | KlickKar Property | Contact us */}
      <Navbar />

      {/* Main Content routing based on activeNav */}
      <main className="flex-1 lg:ml-64">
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

      {/* Corporate Statutory Footer */}
      <div className="lg:ml-64">\n        <Footer />\n      </div>

      {/* Modals & Floating Widgets */}
      <WhatsAppWidget />
      <AIChatbotWidget />
      {isTelegramModalOpen && <Suspense fallback={null}><TelegramBotModal /></Suspense>}
      {selectedInvoice && <Suspense fallback={null}><GSTInvoiceModal /></Suspense>}
      {selectedQuotation && <Suspense fallback={null}><QuotationModal /></Suspense>}
      {isBookingModalOpen && <Suspense fallback={null}><BookingModal /></Suspense>}
      {isAuthModalOpen && <Suspense fallback={null}><LoginModal /></Suspense>}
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
