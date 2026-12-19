import assert from 'node:assert/strict';
import test from 'node:test';

import { resolveAssignableProvider } from '../src/utils/providerAssignment.ts';

const providers = [{ id: 'static-provider', name: 'Configured Provider' }];
const users = [
  { id: 'provider-user', name: 'Provider User', role: 'provider' },
  { id: 'customer-user', name: 'Customer User', role: 'customer' },
  { id: 'admin-user', name: 'Admin User', role: 'admin' },
];

test('resolves configured providers and provider-role user accounts', () => {
  assert.deepEqual(resolveAssignableProvider('static-provider', providers, users), providers[0]);
  assert.deepEqual(resolveAssignableProvider('provider-user', providers, users), users[0]);
});

test('does not allow customer or admin accounts to be assigned as providers', () => {
  assert.equal(resolveAssignableProvider('customer-user', providers, users), undefined);
  assert.equal(resolveAssignableProvider('admin-user', providers, users), undefined);
});

test('returns no provider for an empty or unknown identifier', () => {
  assert.equal(resolveAssignableProvider('', providers, users), undefined);
  assert.equal(resolveAssignableProvider('missing-user', providers, users), undefined);
});
