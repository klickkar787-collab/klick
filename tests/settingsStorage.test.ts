import assert from 'node:assert/strict';
import test from 'node:test';

import { OFFICIAL_COMPANY_DETAILS } from '../src/data/companyDetails.ts';
import {
  persistJsonToBrowserStorage,
  persistSettingsToBrowserStorage,
  removeBrowserStorageItems,
  sanitizeSettingsForBrowserStorage,
} from '../src/utils/settingsStorage.ts';

test('production browser snapshots omit bank details and Telegram bot tokens', () => {
  const settings = structuredClone(OFFICIAL_COMPANY_DETAILS);
  settings.bankAccount.accountNumber = '123456789012';
  settings.telegram.botToken = 'sensitive-token';

  const safe = sanitizeSettingsForBrowserStorage(settings);

  assert.deepEqual(safe.bankAccount, {
    accountHolder: '',
    bankName: '',
    accountNumber: '',
    ifsc: '',
    branch: '',
  });
  assert.equal(safe.telegram.botToken, '');
  assert.equal(safe.companyName, settings.companyName);
  assert.deepEqual(safe.paymentTerms, settings.paymentTerms);
});

test('development browser snapshots may retain bank details but always omit Telegram bot tokens', () => {
  const settings = structuredClone(OFFICIAL_COMPANY_DETAILS);
  settings.bankAccount.accountNumber = '123456789012';
  settings.telegram.botToken = 'sensitive-token';

  const safe = sanitizeSettingsForBrowserStorage(settings, true);

  assert.deepEqual(safe.bankAccount, settings.bankAccount);
  assert.equal(safe.telegram.botToken, '');
});

test('browser persistence writes only sanitized settings', () => {
  const settings = structuredClone(OFFICIAL_COMPANY_DETAILS);
  settings.bankAccount.accountNumber = '123456789012';
  settings.telegram.botToken = 'sensitive-token';
  let stored = '';

  const success = persistSettingsToBrowserStorage({
    setItem: (_key: string, value: string) => { stored = value; },
  }, 'settings', settings);

  assert.equal(success, true);
  const parsed = JSON.parse(stored);
  assert.equal(parsed.bankAccount.accountNumber, '');
  assert.equal(parsed.telegram.botToken, '');
});

test('browser storage failures are contained and reported as false', () => {
  const success = persistSettingsToBrowserStorage({
    setItem: () => { throw new Error('storage unavailable'); },
  }, 'settings', OFFICIAL_COMPANY_DETAILS);

  assert.equal(success, false);
});

test('browser storage accessor failures are contained before attempting a write', () => {
  const success = persistSettingsToBrowserStorage(
    () => { throw new Error('storage access denied'); },
    'settings',
    OFFICIAL_COMPANY_DETAILS,
  );

  assert.equal(success, false);
});


test('generic browser JSON writes contain storage accessor, serialization, and write failures', () => {
  let stored = '';
  assert.equal(persistJsonToBrowserStorage(
    { setItem: (_key: string, value: string) => { stored = value; } },
    'cache',
    { safe: true },
  ), true);
  assert.deepEqual(JSON.parse(stored), { safe: true });
  assert.equal(persistJsonToBrowserStorage(
    () => { throw new Error('storage access denied'); },
    'cache',
    {},
  ), false);
  assert.equal(persistJsonToBrowserStorage(
    { setItem: () => { throw new Error('quota exceeded'); } },
    'cache',
    {},
  ), false);
  assert.equal(persistJsonToBrowserStorage(
    { setItem: () => { throw new Error('should not be called'); } },
    'cache',
    undefined,
  ), false);
});

test('browser cache cleanup contains storage accessor and removal failures', () => {
  const removed: string[] = [];
  assert.equal(removeBrowserStorageItems(
    { removeItem: (key: string) => { removed.push(key); } },
    ['legacy-user', 'legacy-role'],
  ), true);
  assert.deepEqual(removed, ['legacy-user', 'legacy-role']);
  assert.equal(removeBrowserStorageItems(
    () => { throw new Error('storage access denied'); },
    ['legacy-user'],
  ), false);
  assert.equal(removeBrowserStorageItems(
    { removeItem: () => { throw new Error('storage unavailable'); } },
    ['legacy-user'],
  ), false);
});
