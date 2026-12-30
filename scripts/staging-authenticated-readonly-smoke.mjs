import assert from 'node:assert/strict';

const STAGING_ORIGIN = 'https://klickkar-security-staging.onrender.com';
const baseUrl = process.env.STAGING_BASE_URL;
assert.equal(baseUrl, STAGING_ORIGIN, 'Authenticated read-only smoke is restricted to the approved staging origin.');

const roleSessions = [
  { role: 'admin', token: process.env.STAGING_ADMIN_SESSION_TOKEN },
  { role: 'customer', token: process.env.STAGING_CUSTOMER_SESSION_TOKEN },
  { role: 'provider', token: process.env.STAGING_PROVIDER_SESSION_TOKEN },
].filter((session) => typeof session.token === 'string' && session.token.length > 0);

assert.ok(roleSessions.length > 0, 'Set at least one pre-issued staging role session token in GitHub Actions secrets.');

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
  for (const key of ['bookings', 'quotations', 'invoices', 'payments', 'providers']) {
    assert.ok(Array.isArray(payload?.[key]), `The ${role} workflow snapshot must include a ${key} array.`);
  }
  if (role === 'provider') {
    assert.deepEqual(payload.invoices, [], 'Provider snapshots must not expose invoice collections.');
    assert.deepEqual(payload.payments, [], 'Provider snapshots must not expose payment collections.');
    assert.ok(payload.providers.every((provider) => provider.user_id === userId), 'Provider snapshots must contain only the authenticated provider profile.');
    const providerIds = new Set(payload.providers.map((provider) => provider.id));
    assert.ok(payload.bookings.every((booking) => providerIds.has(booking.assigned_provider_id)), 'Provider snapshots must contain only bookings assigned to that provider.');
  }
  if (role === 'customer') {
    assert.deepEqual(payload.providers, [], 'Customer snapshots must not expose the provider directory.');
    for (const collection of ['bookings', 'quotations', 'invoices']) {
      assert.ok(payload[collection].every((record) => record.customer_user_id === userId), `Customer ${collection} must belong to the authenticated account.`);
    }
    assert.ok(payload.payments.every((payment) => payment.invoice_id !== null || payment.customer_user_id === userId), 'Uninvoiced customer payments must belong to the authenticated account.');
  }
}

async function verifyAdmin(cookieName, token) {
  const usersResponse = await expectStatus('/api/admin/users', cookieName, token, 200);
  const usersPayload = await usersResponse.json();
  assert.ok(Array.isArray(usersPayload?.users), 'Admin user directory response must contain a users array.');

  const settingsResponse = await expectStatus('/api/admin/settings', cookieName, token, 200);
  const settingsPayload = await settingsResponse.json();
  assert.ok(Object.hasOwn(settingsPayload || {}, 'settings'), 'Admin settings response must include the settings field.');

  const targetResponse = await expectStatus('/api/admin/system/database-target', cookieName, token, 200);
  const targetPayload = await targetResponse.json();
  assert.equal(targetPayload?.status, 'verified', 'Admin staging database target must be verified.');
  assert.equal(targetPayload?.connectedToExpectedBranch, true, 'Admin staging database must match its configured expected branch.');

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
