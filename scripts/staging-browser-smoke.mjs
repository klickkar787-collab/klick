import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const STAGING_ORIGIN = 'https://klickkar-security-staging.onrender.com';
const baseUrl = process.env.STAGING_BASE_URL;
assert.equal(baseUrl, STAGING_ORIGIN, 'Browser smoke is restricted to the approved staging origin.');

const browser = await chromium.launch({ headless: true });
const pageErrors = [];
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.locator('#root').waitFor({ state: 'attached', timeout: 20_000 });
  await page.locator('#klickkar-primary-sidebar').waitFor({ state: 'attached' });
  await page.getByRole('button', { name: 'Open navigation menu' }).click();

  const mobileSidebar = page.locator('#klickkar-primary-sidebar');
  const servicesButton = mobileSidebar.getByRole('button', { name: 'Our Services', exact: true });
  await servicesButton.waitFor({ state: 'visible' });
  await servicesButton.click();
  await assert.doesNotReject(async () => {
    await page.locator('#klickkar-primary-sidebar')
      .getByRole('button', { name: 'Our Services', exact: true })
      .waitFor({ state: 'visible' });
  });
  assert.equal(
    await page.locator('#klickkar-primary-sidebar')
      .getByRole('button', { name: 'Our Services', exact: true })
      .getAttribute('aria-current'),
    'page',
    'Mobile sidebar navigation should activate the selected page.',
  );

  const loginCta = page.getByRole('button', { name: 'Log in to your customer account' });
  const bookCta = page.getByRole('button', { name: 'Book a service or request a quotation' });
  await loginCta.waitFor({ state: 'visible' });
  await bookCta.waitFor({ state: 'visible' });
  assert.ok(await loginCta.isVisible());
  assert.ok(await bookCta.isVisible());

  await page.getByRole('button', { name: 'Open navigation menu' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Open navigation menu' }).waitFor({ state: 'visible' });
  assert.equal(await page.getByRole('button', { name: 'Open navigation menu' }).getAttribute('aria-expanded'), 'false');

  await context.close();

  const desktopContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const desktop = await desktopContext.newPage();
  desktop.on('pageerror', (error) => pageErrors.push(error.message));
  await desktop.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  const sidebar = desktop.locator('#klickkar-primary-sidebar');
  await sidebar.waitFor({ state: 'attached' });
  const collapseButton = desktop.getByRole('button', { name: 'Collapse sidebar navigation' });
  await collapseButton.waitFor({ state: 'visible' });
  await collapseButton.click();
  assert.equal(
    await desktop.getByRole('button', { name: 'Expand sidebar navigation' }).getAttribute('aria-expanded'),
    'false',
    'Desktop sidebar should enter the collapsed state.',
  );
  await desktop.getByRole('button', { name: 'Expand sidebar navigation' }).click();
  assert.equal(
    await desktop.getByRole('button', { name: 'Collapse sidebar navigation' }).getAttribute('aria-expanded'),
    'true',
    'Desktop sidebar should return to the expanded state.',
  );
  await desktopContext.close();

  assert.deepEqual(pageErrors, [], 'No uncaught JavaScript errors should occur during smoke navigation.');
  console.log('PASS mobile: hamburger, sidebar navigation, sticky Login/Book CTA, Escape close');
  console.log('PASS desktop: sidebar collapse and expand');
  console.log('PASS browser runtime: no uncaught page errors');
} finally {
  await browser.close();
}
