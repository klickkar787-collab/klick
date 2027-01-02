import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('customer portal visuals preserve customer-scoped records and payment actions', () => {
  const source = read('../src/components/customer/CustomerPortal.tsx');
  assert.ok(source.includes('matchesEmail || matchesPhone'));
  assert.ok(source.includes('setSelectedInvoice'));
  assert.ok(source.includes('setSelectedQuotation'));
  assert.ok(source.includes('openPaymentModal'));
  assert.ok(source.includes('kk-customer-portal'));
  assert.ok(source.includes('kk-portal-record-card'));
});

test('provider and admin portal visuals preserve their existing dashboard entry points', () => {
  const provider = read('../src/components/provider/ProviderPortal.tsx');
  const admin = read('../src/components/admin/AdminDashboard.tsx');

  assert.ok(provider.includes('currentUser.role'));
  assert.ok(provider.includes('kk-provider-portal'));
  assert.ok(provider.includes('kk-provider-portal-hero'));
  assert.ok(admin.includes('currentUser'));
  assert.ok(admin.includes('activeTab'));
  assert.ok(admin.includes('kk-admin-dashboard'));
  assert.ok(admin.includes('kk-admin-portal-hero'));
});

test('login and footer visual hooks retain auth handlers and official data bindings', () => {
  const login = read('../src/components/auth/LoginModal.tsx');
  const footer = read('../src/components/layout/Footer.tsx');
  const styles = read('../src/index.css');

  assert.ok(login.includes('handleLoginSubmit'));
  assert.ok(login.includes('handleRegisterSubmit'));
  assert.ok(login.includes('kk-login-dialog'));
  assert.ok(login.includes('kk-login-tabs'));

  assert.ok(footer.includes('setActiveNav(s.id)'));
  assert.ok(footer.includes('settings.legalEntity'));
  assert.ok(footer.includes('settings.bankAccount.accountNumber'));
  assert.ok(footer.includes('kk-footer-panel'));

  assert.ok(styles.includes('@media (hover: hover) and (pointer: fine)'));
  assert.ok(styles.includes('@media (max-width: 640px)'));
  assert.ok(styles.includes('@media (prefers-reduced-motion: reduce)'));
});


test('customer and provider portals expose the shared authenticated profile editor', () => {
  const customer = read('../src/components/customer/CustomerPortal.tsx');
  const provider = read('../src/components/provider/ProviderPortal.tsx');
  const profile = read('../src/components/common/ProfileSettings.tsx');
  const context = read('../src/context/AppContext.tsx');
  const auth = read('../src/server/authRoutes.ts');

  assert.ok(customer.includes("import { ProfileSettings } from '../common/ProfileSettings'"));
  assert.ok(provider.includes("import { ProfileSettings } from '../common/ProfileSettings'"));
  assert.ok(profile.includes('aria-modal="true"'));
  assert.ok(profile.includes('aria-labelledby="kk-profile-title"'));
  assert.ok(profile.includes('currentUser.email'));
  assert.ok(profile.includes('Save Profile'));
  assert.ok(profile.includes('updateOwnProfile({'));
  assert.ok(profile.includes('avatarPreset'));
  assert.ok(profile.includes('Choose an avatar style'));
  assert.ok(profile.includes('max-h-[min(74dvh,38rem)]'));
  assert.ok(profile.includes('max-w-sm'));
  assert.ok(profile.includes('space-y-2 overflow-y-auto overscroll-contain'));
  assert.ok(profile.includes('h-9 w-9 rounded-full object-cover'));
  assert.ok(profile.includes('flex shrink-0 flex-row'));
  assert.ok(profile.includes('translate-y-[0.5in]'));
  assert.ok(context.includes("fetch('/api/auth/profile'"));
  assert.ok(auth.includes("router.patch('/profile'"));
  assert.ok(auth.includes("'account.profile.updated'"));
});
