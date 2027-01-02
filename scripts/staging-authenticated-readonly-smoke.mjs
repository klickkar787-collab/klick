import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { assertWorkflowSnapshotScope } from './staging-authenticated-readonly-assertions.mjs';

const STAGING_ORIGIN = 'https://klickkar-security-staging.onrender.com';
const baseUrl = process.env.STAGING_BASE_URL;
assert.equal(baseUrl, STAGING_ORIGIN, 'Authenticated read-only smoke is restricted to the approved staging origin.');

const roleSessions = [
  { role: 'admin', token: process.env.STAGING_ADMIN_SESSION_TOKEN },
  { role: 'customer', token: process.env.STAGING_CUSTOMER_SESSION_TOKEN },
  { role: 'provider', token: process.env.STAGING_PROVIDER_SESSION_TOKEN },
].filter((session) => typeof session.token === 'string' && session.token.length > 0);

assert.ok(
  roleSessions.length > 0,
  'Authenticated staging checks require at least one pre-issued role session (admin, customer, or provider); configure one or more GitHub Actions role secrets, or leave all three unset to skip.',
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
  return payload;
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
  return await verifySnapshot(cookieName, token, 'admin', undefined);
}

async function verifyNonAdminBoundaries(cookieName, token, role, userId) {
  await expectStatus('/api/admin/users', cookieName, token, 403);
  await expectStatus('/api/admin/settings', cookieName, token, 403);
  await expectStatus('/api/admin/system/database-target', cookieName, token, 403);
  await expectStatus('/api/properties/admin', cookieName, token, 403);
  return await verifySnapshot(cookieName, token, role, userId);
}

async function verifyExistingInvoicePdf(cookieName, token, invoiceCount) {
  if (invoiceCount === 0) {
    console.log('SKIP authenticated invoice PDF browser smoke: staging contains no existing invoice; no fixture will be created.');
    return;
  }

  const browser = await chromium.launch({ headless: true });
  let temporaryDirectory;
  try {
    const context = await browser.newContext({ acceptDownloads: true });
    await context.addCookies([{
      name: cookieName,
      value: token,
      url: baseUrl,
      httpOnly: true,
      secure: cookieName.startsWith('__Host-'),
      sameSite: 'Lax',
    }]);
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    const accountTrigger = page.locator('button[title^="Logged in as "]');
    await accountTrigger.waitFor({ state: 'visible', timeout: 20_000 });
    await accountTrigger.click();

    const invoicesTab = page.getByRole('tab', { name: /GST Invoices/ });
    await invoicesTab.waitFor({ state: 'visible', timeout: 20_000 });
    await invoicesTab.click();

    const viewButtons = page.getByRole('button', { name: /View \/ Print/ });
    await viewButtons.first().waitFor({ state: 'visible', timeout: 20_000 });
    await viewButtons.first().click();

    const printArea = page.locator('#printable-invoice');
    await printArea.waitFor({ state: 'visible', timeout: 20_000 });
    assert.ok((await printArea.innerText()).trim().length > 100,
      'The existing invoice print area must contain rendered document content.');

    await page.evaluate(() => {
      window.__klickKarPrintCalled = false;
      window.print = () => { window.__klickKarPrintCalled = true; };
    });
    await page.getByRole('button', { name: 'Print', exact: true }).click();
    assert.equal(await page.evaluate(() => window.__klickKarPrintCalled), true,
      'The invoice Print action must invoke the browser print handler.');

    await page.emulateMedia({ media: 'print' });
    const printStyle = await printArea.evaluate((element) => {
      const style = getComputedStyle(element);
      return { visibility: style.visibility, display: style.display, position: style.position };
    });
    assert.deepEqual(printStyle, { visibility: 'visible', display: 'block', position: 'fixed' },
      'The invoice must be isolated and visible in print media.');
    await page.emulateMedia({ media: 'screen' });

    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 20_000 }),
      page.getByRole('button', { name: 'Download PDF', exact: true }).click(),
    ]);
    assert.match(download.suggestedFilename(), /\.pdf$/i,
      'Invoice PDF download must use a PDF filename.');

    temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'klickkar-invoice-pdf-'));
    const pdfPath = path.join(temporaryDirectory, 'invoice.pdf');
    await download.saveAs(pdfPath);
    const pdf = await readFile(pdfPath);
    assert.equal(pdf.subarray(0, 5).toString('ascii'), '%PDF-',
      'Downloaded invoice must have a valid PDF file signature.');
    assert.ok(pdf.length > 500, 'Downloaded invoice PDF must not be empty or truncated.');
    assert.deepEqual(pageErrors, [], 'Invoice print/download must not produce browser page errors.');

    console.log('PASS authenticated invoice PDF smoke: existing invoice view, print media and PDF download; no writes performed.');
  } finally {
    await browser.close();
    if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true });
  }
}

async function verifyExistingReceiptPdf(cookieName, token, receiptCount) {
  if (receiptCount === 0) {
    console.log('SKIP authenticated receipt PDF browser smoke: customer staging account has no confirmed invoice receipts; no payment fixture will be created.');
    return;
  }

  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext();
    await context.addCookies([{
      name: cookieName,
      value: token,
      url: baseUrl,
      httpOnly: true,
      secure: cookieName.startsWith('__Host-'),
      sameSite: 'Lax',
    }]);
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    const accountTrigger = page.locator('button[title^="Logged in as "]');
    await accountTrigger.waitFor({ state: 'visible', timeout: 20_000 });
    await accountTrigger.click();

    const invoicesTab = page.getByRole('button', { name: /GST Tax Invoices/ });
    await invoicesTab.waitFor({ state: 'visible', timeout: 20_000 });
    await invoicesTab.click();

    const receiptButton = page.getByRole('button', { name: /^View receipt /i }).first();
    await receiptButton.waitFor({ state: 'visible', timeout: 20_000 });
    const receiptLabel = await receiptButton.getAttribute('aria-label');
    assert.ok(receiptLabel, 'A confirmed invoice receipt action must expose an accessible label.');
    await receiptButton.click();

    const printArea = page.locator('#payment-receipt-print-area');
    await printArea.waitFor({ state: 'visible', timeout: 20_000 });
    const receiptText = (await printArea.innerText()).trim();
    assert.ok(receiptText.length > 100, 'The existing receipt print area must contain rendered document content.');
    assert.ok(receiptText.includes(receiptLabel.replace(/^View receipt /i, '')),
      'The receipt modal must display the same receipt reference selected in the customer invoice list.');

    await page.evaluate(() => {
      window.__klickKarPrintCalled = false;
      window.print = () => { window.__klickKarPrintCalled = true; };
    });
    await page.getByRole('button', { name: 'Print Receipt', exact: true }).click();
    assert.equal(await page.evaluate(() => window.__klickKarPrintCalled), true,
      'The receipt Print action must invoke the browser print handler.');

    await page.emulateMedia({ media: 'print' });
    const printStyle = await printArea.evaluate((element) => {
      const style = getComputedStyle(element);
      return { visibility: style.visibility, display: style.display, position: style.position };
    });
    assert.deepEqual(printStyle, { visibility: 'visible', display: 'block', position: 'fixed' },
      'The receipt must be isolated and visible in print media.');

    const pdf = await page.pdf({ format: 'A4', printBackground: true });
    assert.equal(pdf.subarray(0, 5).toString('ascii'), '%PDF-',
      'The printed receipt must produce a valid PDF signature.');
    assert.ok(pdf.length > 500, 'The printed receipt PDF must not be empty or truncated.');
    assert.deepEqual(pageErrors, [], 'Receipt print/PDF must not produce browser page errors.');

    console.log('PASS authenticated receipt PDF smoke: existing confirmed receipt view, print media and PDF output; no writes performed.');
  } finally {
    await browser.close();
  }
}

for (const { role, token } of roleSessions) {
  assertSessionToken(token, role);
  const session = await resolveSessionCookieName(token, role);
  if (role === 'admin') {
    const snapshot = await verifyAdmin(session.cookieName, token);
    await verifyExistingInvoicePdf(session.cookieName, token, snapshot.invoices.length);
  } else {
    const snapshot = await verifyNonAdminBoundaries(session.cookieName, token, role, session.userId);
    if (role === 'customer') {
      const invoiceIds = new Set(snapshot.invoices.map((invoice) => String(invoice.id)));
      const confirmedReceiptCount = snapshot.payments.filter((payment) =>
        invoiceIds.has(String(payment.invoice_id))
        && (payment.status === 'Paid' || payment.status === 'Partially Paid')).length;
      await verifyExistingReceiptPdf(session.cookieName, token, confirmedReceiptCount);
    }
  }
  console.log(`PASS authenticated read-only staging smoke: ${role} account and role-scoped GET endpoints`);
}

console.log('PASS authenticated staging smoke: GET-only checks completed; no booking, payment, session or CMS mutations were sent.');
