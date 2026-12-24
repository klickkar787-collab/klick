import assert from 'node:assert/strict';
import test from 'node:test';

import { maskBankAccountNumber } from '../src/utils/bankAccountDisplay.ts';

test('bank account display masks all but the final four digits', () => {
  assert.equal(maskBankAccountNumber('123456789012'), '••••••••9012');
});

test('bank account display always masks short account values', () => {
  assert.equal(maskBankAccountNumber('1234'), '••••••1234');
  assert.equal(maskBankAccountNumber('12'), '••••••12');
});

test('bank account display ignores whitespace when masking', () => {
  assert.equal(maskBankAccountNumber('1234 5678 9012'), '••••••••9012');
});

test('bank account display handles missing values', () => {
  assert.equal(maskBankAccountNumber(''), '');
  assert.equal(maskBankAccountNumber(null), '');
  assert.equal(maskBankAccountNumber(undefined), '');
});
