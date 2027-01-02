import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const STAGING_ORIGIN = 'https://klickkar-security-staging.onrender.com';
const baseUrl = process.env.STAGING_BASE_URL;
assert.equal(baseUrl, STAGING_ORIGIN, 'Browser smoke is restricted to the approved staging origin.');

async function assertNoHorizontalOverflow(targetPage, label) {
  const dimensions = await targetPage.evaluate(() => ({
    viewportWidth: document.documentElement.clientWidth,
    documentWidth: Math.max(
      document.documentElement.scrollWidth,
      document.body?.scrollWidth ?? 0,
    ),
  }));
  assert.ok(
    dimensions.documentWidth <= dimensions.viewportWidth + 1,
    `${label} has horizontal overflow: document ${dimensions.documentWidth}px exceeds viewport ${dimensions.viewportWidth}px.`,
  );
}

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

  const navigationResponse = await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  const navigationDetails = {
    status: navigationResponse?.status() ?? null,
    responseUrl: navigationResponse?.url() ?? null,
    finalUrl: page.url(),
    contentType: navigationResponse ? await navigationResponse.headerValue('content-type') : null,
  };
  console.log(`STAGING_NAVIGATION_DIAGNOSTIC ${JSON.stringify(navigationDetails)}`);

  const root = page.locator('#root');
  if (await root.count() === 0) {
    const [title, bodyPreview] = await Promise.all([
      page.title().catch(() => ''),
      page.locator('body').innerText({ timeout: 2_000 }).catch(() => '<body unavailable>'),
    ]);
    console.error(`STAGING_DOCUMENT_DIAGNOSTIC ${JSON.stringify({
      ...navigationDetails,
      title,
      bodyPreview: bodyPreview.slice(0, 500),
    })}`);
  }
  await root.waitFor({ state: 'attached', timeout: 20_000 });
  const mobileSidebar = page.locator('#klickkar-primary-sidebar');
  await mobileSidebar.waitFor({ state: 'attached', timeout: 20_000 });
  assert.equal(await mobileSidebar.getAttribute('aria-hidden'), 'true',
    'A closed mobile sidebar must be hidden from assistive technology.');
  assert.equal(await mobileSidebar.evaluate((element) => element.hasAttribute('inert')), true,
    'A closed mobile sidebar must be removed from the keyboard tab order.');

  await page.getByRole('button', { name: 'Open navigation menu' }).click();
  await page.waitForFunction(() => document.activeElement?.id === 'klickkar-sidebar-search');
  assert.equal(await mobileSidebar.getAttribute('aria-hidden'), 'false',
    'An open mobile sidebar must be exposed to assistive technology.');
  assert.equal(await mobileSidebar.evaluate((element) => element.hasAttribute('inert')), false,
    'An open mobile sidebar must allow keyboard interaction.');
  await page.keyboard.press('Shift+Tab');
  assert.equal(
    await page.evaluate(() => document.activeElement?.textContent?.trim()),
    'Book Now',
    'Shift+Tab from the first mobile drawer control must wrap to the last control.',
  );
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'klickkar-sidebar-search',
    'Tab from the last mobile drawer control must wrap to the first control.');

  const servicesButton = mobileSidebar.getByRole('button', { name: 'Our Services', exact: true });
  await servicesButton.waitFor({ state: 'visible' });
  await servicesButton.click();
  await page.getByRole('heading', { name: 'Services for Projects, Homes & Businesses' }).waitFor({ state: 'visible' });
  assert.equal(
    await mobileSidebar.locator('nav[aria-label="Sidebar navigation"] button[aria-current="page"]').first().innerText(),
    'Our Services',
    'Mobile sidebar navigation should activate the Our Services page.',
  );
  assert.equal(await mobileSidebar.getAttribute('aria-hidden'), 'true',
    'Selecting a mobile destination must hide the closed sidebar from assistive technology.');
  assert.equal(await mobileSidebar.evaluate((element) => element.hasAttribute('inert')), true,
    'Selecting a mobile destination must remove the closed sidebar from the tab order.');
  assert.equal(
    await page.evaluate(() => document.activeElement?.getAttribute('aria-label')),
    'Open navigation menu',
    'Selecting a mobile destination must return focus to the menu toggle.',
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
  assert.equal(await mobileSidebar.getAttribute('aria-hidden'), 'true');
  assert.equal(await mobileSidebar.evaluate((element) => element.hasAttribute('inert')), true);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Open navigation menu',
    'Escape must close the drawer and restore focus to its toggle.');

  await page.getByRole('button', { name: 'Open navigation menu' }).click();
  await page.getByRole('button', { name: 'Close navigation overlay' }).click({ position: { x: 300, y: 500 } });
  assert.equal(await mobileSidebar.getAttribute('aria-hidden'), 'true',
    'Activating the navigation overlay must close the drawer.');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Open navigation menu',
    'Closing the navigation overlay must restore focus to its toggle.');

  // Stress the mobile-first layouts at a narrow 320px viewport. Exercise the
  // public homepage, service landing page, and property discovery page without
  // submitting an enquiry, booking, or other business record.
  const narrowContext = await browser.newContext({
    viewport: { width: 320, height: 740 },
    isMobile: true,
    deviceScaleFactor: 1,
  });
  const narrowPage = await narrowContext.newPage();
  narrowPage.on('pageerror', (error) => pageErrors.push(error.message));
  await narrowPage.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await narrowPage.locator('#root').waitFor({ state: 'attached', timeout: 20_000 });
  await assertNoHorizontalOverflow(narrowPage, '320px homepage');

  await narrowPage.getByRole('button', { name: 'Open navigation menu' }).click();
  const narrowSidebar = narrowPage.locator('#klickkar-primary-sidebar');
  await narrowSidebar.waitFor({ state: 'attached', timeout: 20_000 });
  await narrowSidebar.getByRole('button', { name: 'Our Services', exact: true }).click();
  await narrowPage.getByRole('heading', { name: 'Services for Projects, Homes & Businesses' }).waitFor({ state: 'visible' });
  await assertNoHorizontalOverflow(narrowPage, '320px Our Services page');

  // The selected route closes the mobile drawer; reopen it before the next navigation.
  await narrowPage.getByRole('button', { name: 'Open navigation menu' }).click();
  await narrowSidebar.evaluate((sidebar) => sidebar.scrollTo({ top: sidebar.scrollHeight, behavior: 'instant' }));
  await narrowSidebar.getByRole('button', { name: 'KlickKar Property', exact: true }).click();
  await narrowPage.getByRole('heading', { name: 'Properties for Sale' }).waitFor({ state: 'visible' });
  await assertNoHorizontalOverflow(narrowPage, '320px property discovery page');
  await narrowContext.close();
  console.log('PASS narrow mobile layout: homepage, Our Services and property discovery have no horizontal document overflow at 320px');

  // Respect the operating-system reduced-motion preference on the public homepage.
  const reducedMotionContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    reducedMotion: 'reduce',
  });
  const reducedMotionPage = await reducedMotionContext.newPage();
  reducedMotionPage.on('pageerror', (error) => pageErrors.push(error.message));
  await reducedMotionPage.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await reducedMotionPage.locator('.kk-hero-shell').waitFor({ state: 'visible', timeout: 20_000 });
  await reducedMotionPage.locator('.kk-hero-feature-card').waitFor({ state: 'attached', timeout: 20_000 });
  const reducedMotionStyles = await reducedMotionPage.evaluate(() => {
    const feature = document.querySelector('.kk-hero-feature-card');
    const probeClasses = [
      { className: 'kk-hero-shortcut', resetTransform: true },
      { className: 'kk-hero-feature-card', resetTransform: true },
      { className: 'kk-service-card', resetTransform: true },
      { className: 'kk-about-visual-card', resetTransform: true },
      { className: 'kk-info-card', resetTransform: true },
      { className: 'kk-company-detail-card', resetTransform: true },
      { className: 'kk-contact-panel', resetTransform: true },
      { className: 'kk-contact-form', resetTransform: true },
      { className: 'kk-process-card', resetTransform: true },
      { className: 'kk-proof-card', resetTransform: true },
      { className: 'kk-client-card', resetTransform: true },
      { className: 'kk-testimonial-card', resetTransform: true },
      { className: 'kk-gallery-card', resetTransform: true },
      { className: 'kk-gallery-image', resetTransform: true },
      { className: 'kk-property-card', resetTransform: true },
      { className: 'kk-property-card-image', resetTransform: true },
      { className: 'kk-property-dialog', resetTransform: true },
      { className: 'kk-service-card-detail', resetTransform: true },
      { className: 'kk-service-card-image', resetTransform: true },
      { className: 'kk-service-detail-block', resetTransform: true },
      { className: 'kk-service-quote-panel', resetTransform: true },
      { className: 'kk-portal-record-card', resetTransform: true },
      { className: 'kk-portal-metric-card', resetTransform: true },
      { className: 'kk-login-dialog', resetTransform: true },
      { className: 'kk-footer-panel', resetTransform: true },
      { className: 'kk-contact-widget-panel' },
      { className: 'kk-quotation-dialog' },
      { className: 'kk-ai-panel' },
      { className: 'kk-admin-nav-tab', resetTransform: true, resetWillChange: true },
    ];
    const probeRoot = document.createElement('div');
    probeRoot.setAttribute('aria-hidden', 'true');
    probeRoot.style.cssText = 'position:fixed;left:-10000px;top:0;width:1px;height:1px;overflow:hidden;';
    document.body.append(probeRoot);
    const motionProbes = probeClasses.map((probe) => {
      const element = document.createElement('div');
      element.className = probe.className;
      probeRoot.append(element);
      const style = getComputedStyle(element);
      return {
        className: probe.className,
        transitionProperty: style.transitionProperty,
        transform: style.transform,
        willChange: style.willChange,
        resetTransform: Boolean(probe.resetTransform),
        resetWillChange: Boolean(probe.resetWillChange),
      };
    });
    probeRoot.remove();
    return {
      preference: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      heroOrbitAnimation: getComputedStyle(document.querySelector('.kk-hero-shell'), '::before').animationName,
      heroOrbitAfterAnimation: getComputedStyle(document.querySelector('.kk-hero-shell'), '::after').animationName,
      heroFeatureTransition: getComputedStyle(feature).transitionProperty,
      heroFeatureTransform: getComputedStyle(feature).transform,
      motionProbes,
    };
  });
  assert.equal(reducedMotionStyles.preference, true, 'The browser context must emulate the reduced-motion preference.');
  assert.equal(reducedMotionStyles.heroOrbitAnimation, 'none', 'Decorative hero orbit animation must be disabled for reduced motion.');
  assert.equal(reducedMotionStyles.heroOrbitAfterAnimation, 'none', 'The secondary decorative hero orbit animation must be disabled for reduced motion.');
  assert.equal(reducedMotionStyles.heroFeatureTransition, 'none', 'Hero feature-card transitions must be disabled for reduced motion.');
  assert.equal(reducedMotionStyles.heroFeatureTransform, 'none', 'Hero feature-card transforms must be disabled for reduced motion.');
  for (const probe of reducedMotionStyles.motionProbes) {
    assert.equal(probe.transitionProperty, 'none',
      `${probe.className} transitions must be disabled for reduced motion.`);
    if (probe.resetTransform) {
      assert.equal(probe.transform, 'none',
        `${probe.className} transforms must be disabled for reduced motion.`);
    }
    if (probe.resetWillChange) {
      assert.equal(probe.willChange, 'auto',
        `${probe.className} must not keep compositor hints under reduced motion.`);
    }
  }
  await reducedMotionContext.close();
  console.log('PASS accessibility: reduced-motion preference disables hero, public-page, property/service, portal, widget and admin-navigation motion');

  await context.close();

  // Verify that the mobile focus trap is released when crossing to desktop,
  // and that focus is moved back to the hamburger when returning to mobile.
  const breakpointContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
  });
  const breakpointPage = await breakpointContext.newPage();
  await breakpointPage.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  const breakpointSidebar = breakpointPage.locator('#klickkar-primary-sidebar');
  await breakpointSidebar.waitFor({ state: 'attached', timeout: 20_000 });
  const breakpointToggle = breakpointPage.locator('button[aria-controls="klickkar-primary-sidebar"]');
  await breakpointToggle.click();
  await breakpointPage.waitForFunction(() => document.activeElement?.id === 'klickkar-sidebar-search');
  await breakpointSidebar.getByRole('button', { name: 'Book Now' }).focus();

  await breakpointPage.setViewportSize({ width: 1440, height: 900 });
  await breakpointPage.waitForFunction(() => {
    const sidebar = document.querySelector('#klickkar-primary-sidebar');
    const toggle = document.querySelector('button[aria-controls="klickkar-primary-sidebar"]');
    return window.matchMedia('(min-width: 1024px)').matches
      && sidebar?.getAttribute('aria-hidden') === 'false'
      && !sidebar.hasAttribute('inert')
      && toggle?.getAttribute('aria-expanded') === 'false';
  });
  await breakpointPage.keyboard.press('Tab');
  assert.equal(
    await breakpointPage.evaluate(() => document.activeElement?.getAttribute('aria-label')),
    'Collapse sidebar navigation',
    'The mobile focus trap must be released on desktop so Tab can continue to desktop controls.',
  );

  const desktopSidebarCollapse = breakpointPage.locator('button[aria-label="Collapse sidebar navigation"]');
  await desktopSidebarCollapse.focus();
  await desktopSidebarCollapse.click();
  await breakpointPage.waitForFunction(() => Boolean(document.querySelector('button[aria-label="Expand sidebar navigation"]')));
  await breakpointPage.setViewportSize({ width: 390, height: 844 });
  await breakpointPage.waitForFunction(() => {
    const sidebar = document.querySelector('#klickkar-primary-sidebar');
    return !window.matchMedia('(min-width: 1024px)').matches
      && sidebar?.getAttribute('aria-hidden') === 'true'
      && sidebar.hasAttribute('inert')
      && document.activeElement?.getAttribute('aria-label') === 'Open navigation menu';
  });
  await breakpointToggle.click();
  await breakpointPage.waitForFunction(() => document.activeElement?.id === 'klickkar-sidebar-search');
  const mobileCategoryToggle = breakpointSidebar.locator('button[aria-label="Expand Prefabrication categories"]');
  await mobileCategoryToggle.waitFor({ state: 'visible' });
  await mobileCategoryToggle.click();
  await breakpointSidebar.getByRole('button', { name: 'Porta Cabin', exact: true }).waitFor({ state: 'visible' });
  await breakpointPage.keyboard.press('Escape');
  assert.equal(
    await breakpointPage.evaluate(() => document.activeElement?.getAttribute('aria-label')),
    'Open navigation menu',
    'Mobile navigation must regain focus after resizing back from desktop.',
  );
  await breakpointContext.close();
  console.log('PASS accessibility: mobile drawer focus behaviour resets correctly across desktop and mobile breakpoints');

  const desktopContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const desktop = await desktopContext.newPage();
  const leadSubmissionRequests = [];
  const mockedPropertyEnquiries = [];
  const browserQaProperties = [
    {
      id: 'browser-qa-property',
      title: 'Browser QA Residential Listing',
      category: 'Residential Property',
      location: 'Sector 62, Noida',
      plotArea: '1200 sq ft',
      builtUpArea: '900 sq ft',
      askingPrice: 10000000,
      createdAt: '2026-12-20T10:00:00.000Z',
      availability: 'Available for Sale',
      imageUrl: '',
      additionalImages: [],
      description: 'Synthetic browser-test listing; not a real customer or property record.',
      features: ['Browser QA feature'],
      isSample: true,
      isPublished: true,
    },
    {
      id: 'browser-qa-property-2',
      title: 'Browser QA Listing 2',
      category: 'Residential Property',
      location: 'Sector 63, Noida',
      plotArea: '1400 sq ft',
      builtUpArea: '1100 sq ft',
      askingPrice: 30000000,
      createdAt: '2026-12-28T10:00:00.000Z',
      availability: 'Available for Sale',
      imageUrl: '',
      additionalImages: [],
      description: 'Synthetic browser-test listing; not a real customer or property record.',
      features: ['Browser QA feature'],
      isSample: true,
      isPublished: true,
    },
    {
      id: 'browser-qa-property-10',
      title: 'Browser QA Listing 10',
      category: 'Residential Property',
      location: 'Sector 64, Noida',
      plotArea: '1000 sq ft',
      builtUpArea: '800 sq ft',
      askingPrice: 20000000,
      createdAt: '2026-12-24T10:00:00.000Z',
      availability: 'Available for Sale',
      imageUrl: '',
      additionalImages: [],
      description: 'Synthetic browser-test listing; not a real customer or property record.',
      features: ['Browser QA feature'],
      isSample: true,
      isPublished: true,
    },
  ];
  desktop.route('**/api/properties', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ properties: browserQaProperties }),
    });
  });
  desktop.route('**/api/properties/enquiries', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    mockedPropertyEnquiries.push(route.request().postDataJSON());
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, leadId: 'browser-qa-mock-lead' }),
    });
  });
  desktop.on('pageerror', (error) => pageErrors.push(error.message));
  desktop.on('request', (request) => {
    const requestUrl = new URL(request.url());
    if (request.method() === 'POST' && requestUrl.pathname === '/api/properties/contact-leads') {
      leadSubmissionRequests.push(request.url());
    }
  });
  await desktop.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });

  // Verify admin-only staging APIs fail closed for an unauthenticated browser.
  // These are read-only GET requests; no customer or operational records are mutated.
  const protectedAdminRoutes = [
    '/api/admin/users',
    '/api/admin/settings',
    '/api/admin/system/database-target',
    '/api/properties/admin',
  ];
  const protectedResponses = await desktop.evaluate(async (routes) => Promise.all(
    routes.map(async (route) => {
      const response = await fetch(route, {
        method: 'GET',
        credentials: 'omit',
        cache: 'no-store',
      });
      return {
        route,
        status: response.status,
        cacheControl: response.headers.get('cache-control'),
      };
    }),
  ), protectedAdminRoutes);
  for (const response of protectedResponses) {
    assert.equal(response.status, 401, `Unauthenticated request to ${response.route} must be rejected.`);
    assert.equal(response.cacheControl, 'no-store',
      `Unauthenticated response from ${response.route} must not be cached.`);
  }
  const cmsWriteResponse = await desktop.evaluate(async () => {
    const response = await fetch('/api/cms', {
      method: 'PUT',
      credentials: 'omit',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bundle: {} }),
    });
    return {
      status: response.status,
      cacheControl: response.headers.get('cache-control'),
    };
  });
  assert.equal(cmsWriteResponse.status, 401,
    'Unauthenticated CMS writes must be rejected before input validation or database access.');
  assert.equal(cmsWriteResponse.cacheControl, 'no-store',
    'Unauthenticated CMS write responses must not be cached.');
  console.log('PASS staging authorization: admin and property-admin reads plus CMS writes reject unauthenticated requests');

  const sidebar = desktop.locator('#klickkar-primary-sidebar');
  await sidebar.waitFor({ state: 'attached' });
  assert.equal(await sidebar.getAttribute('aria-hidden'), 'false',
    'The desktop sidebar must remain exposed when the mobile drawer is closed.');
  assert.equal(await sidebar.evaluate((element) => element.hasAttribute('inert')), false,
    'The desktop sidebar must remain keyboard-accessible when the mobile drawer is closed.');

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

  // Verify transient header overlays dismiss on an outside pointer without
  // activating a navigation item or creating a business record.
  const portalLogin = desktop.getByRole('button', { name: 'Portal Login', exact: true });
  assert.equal(await portalLogin.getAttribute('aria-expanded'), 'false');
  assert.equal(await portalLogin.getAttribute('aria-controls'), 'klickkar-portal-login-menu');
  await portalLogin.click();
  await desktop.getByRole('button', { name: 'Admin Control Panel' }).waitFor({ state: 'visible' });
  assert.equal(await portalLogin.getAttribute('aria-expanded'), 'true',
    'Opening Portal Login must expose its expanded state.');
  assert.equal(await desktop.locator('#klickkar-portal-login-menu').getAttribute('aria-label'), 'Portal login options');
  await desktop.waitForTimeout(100);
  await desktop.getByRole('button', { name: 'KlickKar home' }).click();
  await desktop.getByRole('button', { name: 'Admin Control Panel' }).waitFor({ state: 'detached' });
  assert.equal(await portalLogin.getAttribute('aria-expanded'), 'false',
    'Outside interaction must reset the Portal Login disclosure state.');
  console.log('PASS header navigation: Portal Login dropdown closes on outside pointer');

  const siteSearch = desktop.locator('#klickkar-site-search');
  await siteSearch.fill('KlickKar Property');
  const outsideSearchSuggestions = desktop.getByRole('region', { name: 'Search suggestions' });
  await outsideSearchSuggestions.waitFor({ state: 'visible' });
  await desktop.waitForTimeout(100);
  await desktop.getByRole('button', { name: 'KlickKar home' }).click();
  await outsideSearchSuggestions.waitFor({ state: 'detached' });
  console.log('PASS global search: suggestions close on outside pointer');
  await siteSearch.fill('KlickKar Property');
  const suggestions = desktop.getByRole('region', { name: 'Search suggestions' });
  await suggestions.getByRole('button', { name: /KlickKar Property/ }).first().click();
  await desktop.getByRole('heading', { name: 'Properties for Sale' }).waitFor({ state: 'visible' });

  const propertySearch = desktop.getByRole('textbox', { name: 'Search properties by title, category or location' });
  await propertySearch.fill('Noida');
  assert.equal(await propertySearch.inputValue(), 'Noida', 'Property search should accept a location keyword.');

  await desktop.getByRole('button', { name: 'Residential', exact: true }).click();
  await desktop.waitForURL(/#property-category\/Residential%20Property$/);
  await desktop.getByRole('button', { name: 'All Properties for Sale', exact: true }).click();
  await desktop.waitForURL((url) => !url.hash.startsWith('#property-category/'));

  // Verify the live property sort control against multiple synthetic listings.
  // The fixture is intercepted in-browser; no real listing or database is touched.
  await propertySearch.fill('');
  const propertySort = desktop.getByRole('combobox', { name: 'Sort property listings' });
  await propertySort.selectOption('price-low-high');
  let sortedTitles = await desktop.locator('.kk-property-card h2').allTextContents();
  assert.deepEqual(sortedTitles, [
    'Browser QA Residential Listing',
    'Browser QA Listing 10',
    'Browser QA Listing 2',
  ], 'Price ascending must render synthetic property cards from lowest to highest asking price.');
  await propertySort.selectOption('price-high-low');
  sortedTitles = await desktop.locator('.kk-property-card h2').allTextContents();
  assert.deepEqual(sortedTitles, [
    'Browser QA Listing 2',
    'Browser QA Listing 10',
    'Browser QA Residential Listing',
  ], 'Price descending must render synthetic property cards from highest to lowest asking price.');
  await propertySort.selectOption('newest');
  sortedTitles = await desktop.locator('.kk-property-card h2').allTextContents();
  assert.deepEqual(sortedTitles, [
    'Browser QA Listing 2',
    'Browser QA Listing 10',
    'Browser QA Residential Listing',
  ], 'Newest first must render synthetic property cards in descending creation-date order.');
  await propertySort.selectOption('title-a-z');
  sortedTitles = await desktop.locator('.kk-property-card h2').allTextContents();
  assert.deepEqual(sortedTitles, [
    'Browser QA Listing 2',
    'Browser QA Listing 10',
    'Browser QA Residential Listing',
  ], 'Title sorting must use natural numeric order for synthetic listing titles.');
  await propertySort.selectOption('default');
  sortedTitles = await desktop.locator('.kk-property-card h2').allTextContents();
  assert.deepEqual(sortedTitles, [
    'Browser QA Residential Listing',
    'Browser QA Listing 2',
    'Browser QA Listing 10',
  ], 'Recommended order must restore the original fixture order.');
  console.log('PASS property sorting: recommended, newest, ascending/descending price and natural title order');

  // Exercise the property details and enquiry success states with a synthetic listing
  // and intercepted POST response. No real property or customer record is read or written.
  const propertyCard = desktop.locator('.kk-property-card').filter({ hasText: 'Browser QA Residential Listing' });
  await propertyCard.getByRole('button', { name: 'View Details' }).click();
  const propertyDetailsDialog = desktop.getByRole('dialog', { name: 'Browser QA Residential Listing' });
  await propertyDetailsDialog.waitFor({ state: 'visible' });
  assert.equal(await propertyDetailsDialog.getAttribute('aria-describedby'), 'property-details-description');
  assert.equal(await propertyDetailsDialog.locator('#property-details-description').count(), 1);
  await propertyDetailsDialog.getByRole('button', { name: 'Close property details' }).click();
  await propertyDetailsDialog.waitFor({ state: 'detached' });
  await propertyCard.getByRole('button', { name: 'Enquire Now' }).click();

  const propertyEnquiryDialog = desktop.getByRole('dialog', { name: 'Property Enquiry' });
  await propertyEnquiryDialog.waitFor({ state: 'visible' });
  assert.equal(await propertyEnquiryDialog.getAttribute('aria-describedby'), 'property-enquiry-description');
  assert.equal(await propertyEnquiryDialog.locator('#property-enquiry-description').count(), 1);
  await propertyEnquiryDialog.locator('input[autocomplete="name"]').fill('Browser QA Synthetic User');
  await propertyEnquiryDialog.locator('input[autocomplete="tel"]').fill('9876543210');
  await propertyEnquiryDialog.getByRole('button', { name: 'Submit Enquiry' }).click();
  await propertyEnquiryDialog.getByRole('status').getByText(/Aapki enquiry website par record ho gayi hai/).waitFor({ state: 'visible' });
  assert.equal(await propertyEnquiryDialog.getAttribute('aria-describedby'), 'property-enquiry-description',
    'The enquiry dialog must retain its accessible description after a successful submission.');
  assert.equal(await propertyEnquiryDialog.locator('#property-enquiry-description').count(), 1,
    'The aria-describedby target must remain in the DOM in the success state.');
  assert.equal(mockedPropertyEnquiries.length, 1, 'The synthetic enquiry must be intercepted exactly once.');
  assert.equal(mockedPropertyEnquiries[0]?.enquiry?.name, 'Browser QA Synthetic User');
  assert.equal(mockedPropertyEnquiries[0]?.enquiry?.phone, '9876543210');
  await desktop.keyboard.press('Escape');
  await propertyEnquiryDialog.waitFor({ state: 'detached' });
  assert.equal(await propertyCard.getByRole('button', { name: 'Enquire Now' }).evaluate((element) => element === document.activeElement),
    true, 'Closing the successful enquiry dialog must restore focus to its opener.');
  console.log('PASS property dialogs: details and mocked enquiry success retain accessible descriptions and restore focus');

  // Exercise public Contact form constraints without submitting an enquiry or creating a lead.
  await sidebar.getByRole('button', { name: 'Contact Us', exact: true }).click();
  const contactSection = desktop.locator('#contact-section');
  await contactSection.getByRole('heading', { name: 'Contact KlickKar.com' }).waitFor({ state: 'visible' });
  await contactSection.scrollIntoViewIfNeeded();

  const contactForm = contactSection.locator('form');
  const contactName = contactForm.getByPlaceholder('e.g. Sunil Narang');
  const contactPhone = contactForm.getByPlaceholder('+91 96546 10640');
  const contactLocation = contactForm.getByPlaceholder('e.g. Sector 62, Noida');
  const contactMessage = contactForm.getByPlaceholder('Enter site location, dimensions, timeline...');
  const contactService = contactForm.locator('select');

  assert.equal(await contactName.getAttribute('maxlength'), '120');
  assert.equal(await contactPhone.getAttribute('maxlength'), '16');
  assert.equal(await contactLocation.getAttribute('maxlength'), '240');
  assert.equal(await contactMessage.getAttribute('maxlength'), '2000');
  assert.equal(await contactForm.evaluate((form) => form instanceof HTMLFormElement && form.checkValidity()), false,
    'Required contact details must be validated before submission.');

  await contactName.fill('Browser QA Check');
  await contactPhone.fill('12345');
  await contactLocation.fill('Noida staging test');
  await contactMessage.fill('Read-only browser QA; invalid phone should be rejected before storage.');
  await contactService.selectOption({ label: 'KlickKar Industrial Property' });
  assert.equal(await contactForm.evaluate((form) => form instanceof HTMLFormElement && form.checkValidity()), true,
    'Contact form HTML constraints should pass so application-level phone validation is exercised.');
  await contactForm.getByRole('button', { name: 'Send Direct Inquiry' }).click();
  await contactForm.getByRole('alert').getByText(/valid 10-digit Indian mobile number/i).waitFor({ state: 'visible' });
  assert.equal(await contactSection.getByRole('heading', { name: 'Enquiry Submitted Successfully' }).count(), 0,
    'Invalid contact phone must be rejected before an enquiry is stored.');
  assert.equal(leadSubmissionRequests.length, 0,
    'Invalid Contact Us phone must not POST to the contact-leads API.');
  await contactPhone.fill('+91 98765 43210');
  assert.equal(await contactService.inputValue(), 'KlickKar Industrial Property');
  assert.equal(await contactForm.evaluate((form) => form instanceof HTMLFormElement && form.checkValidity()), true,
    'Complete valid contact details should satisfy browser form validation.');
  console.log('PASS Contact Us: required fields, input limits and valid state without submitting an enquiry');

  // Exercise the public Book Now quotation modal. Verify validation only; never create a booking or lead.
  await sidebar.getByRole('button', { name: 'Book Now', exact: true }).click();
  const bookingDialog = desktop.locator('.kk-booking-dialog');
  await bookingDialog.getByRole('heading', { name: 'Request a Project Quotation' }).waitFor({ state: 'visible' });
  const bookingForm = bookingDialog.locator('form');
  const bookingName = bookingForm.getByPlaceholder('e.g. Ramesh Kumar');
  const bookingPhone = bookingForm.getByPlaceholder('Enter 10-digit mobile number');
  const bookingEmail = bookingForm.getByPlaceholder('name@company.com');
  const bookingAddress = bookingForm.getByPlaceholder('Plot/Flat No, Sector, Landmark, Pin code');
  const bookingDescription = bookingForm.getByPlaceholder(/Need 20x10 Porta Cabin/);
  const bookingNameLabel = bookingForm.locator('label').filter({ hasText: 'Full Name / Company Name' });

  assert.equal(await bookingName.evaluate((element) => getComputedStyle(element).color), 'rgb(15, 23, 42)',
    'Quotation form entered text must use a dark, readable foreground color.');
  assert.equal(await bookingName.evaluate((element) => getComputedStyle(element, '::placeholder').color), 'rgb(71, 85, 105)',
    'Quotation form placeholders must use a darker, readable color.');
  assert.equal(await bookingNameLabel.evaluate((element) => getComputedStyle(element).color), 'rgb(30, 41, 59)',
    'Quotation form labels must use a dark, readable color.');
  assert.equal(await bookingEmail.evaluate((element) => getComputedStyle(element).color), 'rgb(15, 23, 42)');
  assert.equal(await bookingPhone.evaluate((element) => getComputedStyle(element, '::placeholder').color), 'rgb(71, 85, 105)');
  console.log('PASS quotation form contrast: labels, entered values and placeholders use readable dark colors');

  assert.equal(await bookingName.getAttribute('maxlength'), '120');
  assert.equal(await bookingPhone.getAttribute('maxlength'), '20');
  assert.equal(await bookingEmail.getAttribute('maxlength'), '254');
  assert.equal(await bookingAddress.getAttribute('maxlength'), '180');
  assert.equal(await bookingDescription.getAttribute('maxlength'), '1200');
  assert.equal(await bookingForm.evaluate((form) => form instanceof HTMLFormElement && form.checkValidity()), false,
    'Booking enquiry must require customer name, phone and site address before submission.');

  await bookingName.fill('Browser QA Check');
  await bookingPhone.fill('12345');
  await bookingAddress.fill('Noida staging test address');
  await bookingDescription.fill('Read-only browser QA; invalid phone should be rejected before storage.');
  assert.equal(await bookingForm.evaluate((form) => form instanceof HTMLFormElement && form.checkValidity()), true,
    'Booking form HTML constraints should pass so application-level phone validation is exercised.');
  await bookingForm.getByRole('button', { name: 'Submit Enquiry' }).click();
  await bookingForm.getByRole('alert').getByText(/valid 10-digit Indian mobile number/i).waitFor({ state: 'visible' });
  assert.equal(await bookingDialog.getByText(/Enquiry Received Successfully/).count(), 0,
    'Invalid booking phone must be rejected before an enquiry is stored.');
  assert.equal(leadSubmissionRequests.length, 0,
    'Invalid Book Now phone must not POST to the contact-leads API.');
  await bookingPhone.fill('+91 98765 43210');
  assert.equal(await bookingForm.evaluate((form) => form instanceof HTMLFormElement && form.checkValidity()), true,
    'Complete booking enquiry details should satisfy browser form validation.');
  console.log('PASS Book Now: quotation modal, required fields and input limits without submitting a booking');
  await bookingDialog.getByRole('button', { name: 'Close quotation enquiry' }).click();
  await bookingDialog.waitFor({ state: 'detached' });

  assert.equal(leadSubmissionRequests.length, 0,
    'No contact-leads API write may occur during invalid-phone browser validation.');
  console.log('PASS invalid mobile guard: Contact Us and Book Now rejected before any contact-leads API POST');
  // Visit every new public information page through its real footer link.
  // These checks are read-only and do not create bookings, leads or subscriptions.
  const publicInfoPages = [
    { link: 'FAQs', heading: 'Frequently Asked Questions', text: 'How do I request a service or project quotation?' },
    { link: 'Blog & Guides', heading: 'Ideas, Checklists & Project Guides', text: 'Planning a gate automation project' },
    { link: 'Terms & Conditions', heading: 'Terms & Conditions', text: 'A quotation is specific to the scope' },
    { link: 'Privacy Policy', heading: 'Privacy Policy', text: 'This policy describes the categories of information' },
    { link: 'Partner Agreement', heading: 'Partner Agreement', text: 'Submitting an application does not guarantee approval' },
    { link: 'Disclaimers', heading: 'Disclaimers', text: 'Website descriptions, articles, photographs' },
    { link: 'Subscription Plans', heading: 'Subscription Plans', text: 'does not start a subscription or create a charge' },
  ];
  for (const infoPage of publicInfoPages) {
    const footer = desktop.locator('footer');
    await footer.evaluate((element) => element.scrollIntoView({ behavior: 'instant', block: 'end' }));
    const footerLink = desktop.getByRole('button', { name: infoPage.link, exact: true });
    await footerLink.evaluate((button) => button.click());
    await desktop.getByRole('heading', { name: infoPage.heading, exact: true }).waitFor({ state: 'visible' });
    await desktop.getByText(infoPage.text, { exact: false }).first().waitFor({ state: 'visible' });
    console.log(`PASS public page: ${infoPage.heading} opens from the footer with its page content`);
  }

  assert.deepEqual(pageErrors, [], 'No uncaught browser errors should occur during public navigation.');
  console.log('PASS mobile: hamburger, Our Services page, sticky Login/Book CTA, Escape close');
  console.log('PASS desktop: sidebar collapse and expand');
  console.log('PASS global search: KlickKar Property suggestion opens public property page');
  console.log('PASS property discovery: search input and category filter update without submitting enquiries');
  console.log('PASS browser runtime: no uncaught page errors');
  await desktopContext.close();
} finally {
  await browser.close();
}
