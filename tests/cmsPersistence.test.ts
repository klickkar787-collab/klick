import assert from 'node:assert/strict';
import test from 'node:test';
import { hasCmsBundleChanged, serializeCmsBundle } from '../src/utils/cmsPersistence';
import { persistSettingsToBrowserStorage, sanitizeSettingsForBrowserStorage } from '../src/utils/settingsStorage';

const initial = {
  services: [{ id: 'service-1', name: 'Gate Automation' }],
  offers: [],
  siteContent: { testimonials: [], clients: [] },
};

test('CMS serialization is stable for the same loaded snapshot', () => {
  assert.equal(serializeCmsBundle(initial), serializeCmsBundle(initial));
});

test('an unchanged server-loaded CMS snapshot does not require a save', () => {
  const loaded = serializeCmsBundle(initial);
  assert.equal(hasCmsBundleChanged(loaded, loaded), false);
});

test('a CMS edit or missing persisted snapshot requires a save', () => {
  const loaded = serializeCmsBundle(initial);
  const edited = serializeCmsBundle({ ...initial, offers: [{ id: 'offer-1' }] });
  assert.equal(hasCmsBundleChanged(edited, loaded), true);
  assert.equal(hasCmsBundleChanged(loaded, null), true);
});

test('CMS persistence detects nested site-content edits', () => {
  const loaded = serializeCmsBundle(initial);
  const edited = serializeCmsBundle({
    ...initial,
    siteContent: { ...initial.siteContent, testimonials: [{ id: 'testimonial-1', quote: 'Updated' }] },
  });
  assert.equal(hasCmsBundleChanged(edited, loaded), true);
});

test('CMS persistence detects service and offer ordering changes', () => {
  const first = serializeCmsBundle({
    services: [{ id: 'a' }, { id: 'b' }],
    offers: [{ id: 'offer-a' }, { id: 'offer-b' }],
    siteContent: {},
  });
  const reordered = serializeCmsBundle({
    services: [{ id: 'b' }, { id: 'a' }],
    offers: [{ id: 'offer-b' }, { id: 'offer-a' }],
    siteContent: {},
  });
  assert.equal(hasCmsBundleChanged(reordered, first), true);
});

test('CMS serializer preserves the complete bundle envelope for API persistence', () => {
  const serialized = serializeCmsBundle(initial);
  assert.deepEqual(JSON.parse(serialized), { bundle: initial });
});


test('production browser settings storage strips bank account details and Telegram tokens', () => {
  const settings = {
    companyName: 'KlickKar',
    bankAccount: {
      accountHolder: 'KlickKar Pvt Ltd',
      bankName: 'Example Bank',
      accountNumber: '1234567890',
      ifsc: 'EXAM0001234',
      branch: 'Noida',
    },
    telegram: {
      enabled: true,
      botToken: 'never-store-this',
      botUsername: 'klickkar_bot',
      autoReply: false,
    },
  } as any;

  const stored = sanitizeSettingsForBrowserStorage(settings);

  assert.deepEqual(stored.bankAccount, {
    accountHolder: '',
    bankName: '',
    accountNumber: '',
    ifsc: '',
    branch: '',
  });
  assert.equal(stored.telegram.botToken, '');
  assert.equal(stored.telegram.botUsername, 'klickkar_bot');
  assert.equal(stored.companyName, 'KlickKar');
});

test('development browser settings can retain local bank details but never Telegram tokens', () => {
  const settings = {
    companyName: 'KlickKar',
    bankAccount: {
      accountHolder: 'KlickKar Pvt Ltd',
      bankName: 'Example Bank',
      accountNumber: '1234567890',
      ifsc: 'EXAM0001234',
      branch: 'Noida',
    },
    telegram: {
      enabled: true,
      botToken: 'never-store-this',
      botUsername: 'klickkar_bot',
      autoReply: false,
    },
  } as any;

  const stored = sanitizeSettingsForBrowserStorage(settings, true);

  assert.equal(stored.bankAccount.accountNumber, '1234567890');
  assert.equal(stored.telegram.botToken, '');
});


test('settings browser persistence stores only the sanitized production snapshot', () => {
  let storedValue = '';
  const storage = {
    setItem: (_key: string, value: string) => { storedValue = value; },
  };
  const settings = {
    companyName: 'KlickKar',
    bankAccount: {
      accountHolder: 'KlickKar Pvt Ltd',
      bankName: 'Example Bank',
      accountNumber: '1234567890',
      ifsc: 'EXAM0001234',
      branch: 'Noida',
    },
    telegram: {
      enabled: true,
      botToken: 'never-store-this',
      botUsername: 'klickkar_bot',
      autoReply: false,
    },
  } as any;

  assert.equal(persistSettingsToBrowserStorage(storage, 'settings', settings), true);
  const parsed = JSON.parse(storedValue);
  assert.equal(parsed.bankAccount.accountNumber, '');
  assert.equal(parsed.telegram.botToken, '');
  assert.equal(parsed.companyName, 'KlickKar');
  assert.equal(settings.bankAccount.accountNumber, '1234567890');
  assert.equal(settings.telegram.botToken, 'never-store-this');
});

test('settings browser persistence safely reports quota and storage access failures', () => {
  const storage = {
    setItem: () => { throw new Error('QuotaExceededError'); },
  };
  const settings = {
    companyName: 'KlickKar',
    bankAccount: { accountHolder: '', bankName: '', accountNumber: '', ifsc: '', branch: '' },
    telegram: { enabled: false, botToken: '', botUsername: '', autoReply: false },
  } as any;

  assert.equal(persistSettingsToBrowserStorage(storage, 'settings', settings), false);
});
