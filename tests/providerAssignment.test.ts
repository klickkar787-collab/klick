import assert from 'node:assert/strict';
import test from 'node:test';

import { resolveAssignableProvider } from '../src/utils/providerAssignment.ts';

const providers = [{ id: 'static-provider', name: 'Configured Provider', status: 'Active' }];
const users = [
  { id: 'provider-user', name: 'Provider User', role: 'provider', status: 'Active' },
  { id: 'customer-user', name: 'Customer User', role: 'customer', status: 'Active' },
  { id: 'admin-user', name: 'Admin User', role: 'admin', status: 'Active' },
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

test('rejects offline configured providers and inactive provider accounts', () => {
  assert.equal(resolveAssignableProvider('offline-provider', [
    { id: 'offline-provider', name: 'Offline Provider', status: 'Offline' },
  ], []), undefined);
  assert.equal(resolveAssignableProvider('provider-user', providers, [
    { id: 'provider-user', name: 'Provider User', role: 'provider', status: 'Suspended' },
  ]), undefined);
  assert.equal(resolveAssignableProvider('provider-user', providers, [
    { id: 'provider-user', name: 'Provider User', role: 'provider', status: 'Disabled' },
  ]), undefined);
});

test('matches linked provider profiles to their distinct login account IDs', () => {
  const linked = [{ id: 'service-provider-id', userId: 'login-account-id', name: 'Linked Provider', status: 'Active' }];
  assert.equal(resolveAssignableProvider('service-provider-id', linked, [
    { id: 'login-account-id', name: 'Linked Provider', role: 'provider', status: 'Active' },
  ])?.name, 'Linked Provider');
  assert.equal(resolveAssignableProvider('service-provider-id', linked, [
    { id: 'login-account-id', name: 'Linked Provider', role: 'provider', status: 'Suspended' },
  ]), undefined);
  assert.equal(resolveAssignableProvider('service-provider-id', linked, [
    { id: 'login-account-id', name: 'Linked Provider', role: 'customer', status: 'Active' },
  ]), undefined);
  assert.equal(resolveAssignableProvider('service-provider-id', linked, []), undefined);
});

test('keeps local preview provider accounts assignable without a persisted profile', () => {
  const previewUsers = [{ id: 'preview-provider', name: 'Preview Provider', role: 'provider', status: 'Active' }];
  assert.equal(resolveAssignableProvider('preview-provider', [], previewUsers)?.name, 'Preview Provider');
});
