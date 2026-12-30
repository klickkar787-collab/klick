import assert from 'node:assert/strict';
import { assertWorkflowSnapshotScope } from './staging-authenticated-readonly-assertions.mjs';

const STAGING_ORIGIN = 'https://klickkar-security-staging.onrender.com';
const baseUrl = process.env.STAGING_BASE_URL;
assert.equal(baseUrl, STAGING_ORIGIN, 'Authenticated read-only smoke is restricted to the approved staging origin.');

const roleSessions = [
  { role: 'admin', token: process.env.STAGING_ADMIN_SESSION_TOKEN },
  { role: 'customer', token: process.env.STAGING_CUSTOMER_SESSION_TOKEN },
  { role: 'provider', token: process.env.STAGING_PROVIDER_SESSION_TOKEN },
].filter((session) => typeof session.token === 'string' && session.token.length > 0);

assert.equal(
  roleSessions.length,
  3,
  'Authenticated staging checks require all three pre-issued role sessions (admin, customer, provider); configure all three GitHub Actions secrets or leave all three unset to skip.',
);

function assertSessionToken(token, role) {
  // createSessionToken() uses 32 random bytes encoded as base64url (43 characters).
  assert.match(token, /^[A-Za-z0-9_-]{43}$/, `The ${role} session secret must contain only the raw staging session token.`);
}

async function request(path, cookieName, token) {
  const response = await fetch(new URL(path, baseUrl), {
    method: 'GET',
    redirect: 'error',
    cache: 'no-store',
    headers: {
      accept: 'application/json',
      cookie: `${cookieName}=${encodeURIComponent(token)}`,
    },
  });
  const cacheControl = response.headers.get('cache-control') || '';
  assert.match(cacheControl, /no-store/i, `${path} must return Cache-Control: no-store.`);
  return response;
}

async function resolveSessionCookieName(token, role) {
  for (const cookieName of ['__Host-klickkar_session', 'klickkar_session']) {
    const response = await request('/api/auth/me', cookieName, token);
    if (response.status === 200) {
      const payload = await response.json();
      assert.equal(payload?.user?.role, role, `The supplied session must belong to an active ${role} account.`);
      const userId = payload?.user?.id;
      assert.ok(typeof userId === 'string' && userId.length > 0, `The active ${role} session must expose its public account ID.`);
      return { cookieName, userId };
    }
    if (response.status !== 401) {
      throw new Error(`Staging auth lookup returned HTTP ${response.status} for the ${role} session.`);
    }
  }
  throw new Error(`No active staging ${role} session was accepted. Refresh the pre-issued session token.`);
}

async function expectStatus(path, cookieName, token, expectedStatus) {
  const response = await request(path, cookieName, token);
  assert.equal(response.status, expectedStatus, `${path} returned HTTP ${response.status}; expected ${expectedStatus}.`);
  return response;
}

async function verifySnapshot(cookieName, token, role, userId) {
  const response = await expectStatus('/api/workflows/snapshot', cookieName, token, 200);
  const payload = await response.json();
  assertWorkflowSnapshotScope(payload, role, userId);
}

async function verifyAdmin(cookieName, token) {
  const usersResponse = await expectStatus('/api/admin/users', cookieName, token, 200);
  const usersPayload = await usersResponse.json();
  assert.ok(Array.isArray(usersPayload?.users), 'Admin user directory response must contain a users array.');
  for (const user of usersPayload.users) {
    for (const sensitiveField of ['password_hash', 'passwordHash', 'session_token', 'sessionToken']) {
      assert.equal(Object.hasOwn(user, sensitiveField), false, `Admin user responses must not include ${sensitiveField}.`);
    }
  }

  const settingsResponse = await expectStatus('/api/admin/settings', cookieName, token, 200);
  const settingsPayload = await settingsResponse.json();
  assert.ok(Object.hasOwn(settingsPayload || {}, 'settings'), 'Admin settings response must include the settings field.');
  assert.equal(settingsPayload?.settings?.telegram?.botToken, '', 'Admin settings responses must never expose Telegram integration credentials.');

  const targetResponse = await expectStatus('/api/admin/system/database-target', cookieName, token, 200);
  const targetPayload = await targetResponse.json();
  assert.deepEqual(targetPayload, {
    status: 'verified',
    expectedBranchConfigured: true,
    connectedToExpectedBranch: true,
  }, 'Admin database diagnostics must verify the expected branch without exposing branch identifiers or connection strings.');

  await expectStatus('/api/properties/admin', cookieName, token, 200);
  await verifySnapshot(cookieName, token, 'admin', undefined);
}

async function verifyNonAdminBoundaries(cookieName, token, role, userId) {
  await expectStatus('/api/admin/users', cookieName, token, 403);
  await expectStatus('/api/admin/settings', cookieName, token, 403);
  await expectStatus('/api/admin/system/database-target', cookieName, token, 403);
  await expectStatus('/api/properties/admin', cookieName, token, 403);
  await verifySnapshot(cookieName, token, role, userId);
}

for (const { role, token } of roleSessions) {
  assertSessionToken(token, role);
  const session = await resolveSessionCookieName(token, role);
  if (role === 'admin') await verifyAdmin(session.cookieName, token);
  else await verifyNonAdminBoundaries(session.cookieName, token, role, session.userId);
  console.log(`PASS authenticated read-only staging smoke: ${role} account and role-scoped GET endpoints`);
}

console.log('PASS authenticated staging smoke: GET-only checks completed; no booking, payment, session or CMS mutations were sent.');
