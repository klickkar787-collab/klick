import assert from 'node:assert/strict';
import test from 'node:test';

import { OFFICIAL_COMPANY_DETAILS } from '../src/data/companyDetails.ts';
import { validatePersistedAppSettings } from '../src/server/settingsValidation.ts';

test('persisted company settings are validated and integration credentials are always stripped', () => {
  const input = structuredClone(OFFICIAL_COMPANY_DETAILS);
  input.telegram.botToken = 'must-never-be-persisted';

  const result = validatePersistedAppSettings(input);

  assert.ok(result);
  assert.equal(result.telegram.botToken, '');
  assert.deepEqual(result.bankAccount, OFFICIAL_COMPANY_DETAILS.bankAccount);
  assert.deepEqual(result.paymentTerms, OFFICIAL_COMPANY_DETAILS.paymentTerms);
});

test('persisted company settings reject malformed nested fields and oversized values', () => {
  const oversized = structuredClone(OFFICIAL_COMPANY_DETAILS);
  oversized.bankAccount.accountNumber = '1'.repeat(65);
  assert.equal(validatePersistedAppSettings(oversized), null);

  const malformed = structuredClone(OFFICIAL_COMPANY_DETAILS);
  (malformed.paymentTerms as unknown as { termsClauses: unknown }).termsClauses = 'not-an-array';
  assert.equal(validatePersistedAppSettings(malformed), null);

  const invalidNumber = structuredClone(OFFICIAL_COMPANY_DETAILS);
  invalidNumber.paymentTerms.standardAdvancePercentage = Number.NaN;
  assert.equal(validatePersistedAppSettings(invalidNumber), null);
});

test('persisted company settings reject missing nested structures', () => {
  const missing = { ...structuredClone(OFFICIAL_COMPANY_DETAILS), bankAccount: null };
  assert.equal(validatePersistedAppSettings(missing), null);
});
