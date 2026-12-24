import assert from 'node:assert/strict';
import test from 'node:test';

import { OFFICIAL_COMPANY_DETAILS } from '../src/data/companyDetails.ts';
import {
  persistSettingsToBrowserStorage,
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

