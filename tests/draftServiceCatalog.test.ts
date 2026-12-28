import assert from 'node:assert/strict';
import test from 'node:test';

import { HOME_SERVICE_DRAFTS } from '../src/data/draftServiceCatalog.ts';

test('home service import catalogue contains 55 unique unpublished Price on Request drafts', () => {
  assert.equal(HOME_SERVICE_DRAFTS.length, 55);
  assert.equal(new Set(HOME_SERVICE_DRAFTS.map((service) => service.id)).size, 55);

  for (const service of HOME_SERVICE_DRAFTS) {
    assert.equal(service.published, false, `${service.id} must remain unpublished`);
    assert.equal(service.priceOnRequest, true, `${service.id} must use Price on Request`);
    assert.equal(service.basePrice, 0, `${service.id} must not carry an unapproved price`);
    assert.equal(service.hsnSac, '', `${service.id} must not carry an unverified HSN/SAC code`);
    assert.equal(service.imageUrl, '', `${service.id} must not use an unapproved stock image`);
  }
});


test('draft service categories follow the approved KlickKar service navigation', () => {
  const allowedCategories = new Set([
    'AC Services',
    'Maintenance',
    'Renovation',
    'Construction',
    'Security',
  ]);

  for (const service of HOME_SERVICE_DRAFTS) {
    assert.ok(
      allowedCategories.has(service.category),
      `${service.id} uses an unapproved navigation category: ${service.category}`,
    );
  }

  assert.equal(HOME_SERVICE_DRAFTS.find((service) => service.id === 'srv-cctv-repair')?.category, 'Security');
  assert.equal(HOME_SERVICE_DRAFTS.find((service) => service.id === 'srv-civil-work')?.category, 'Construction');
  assert.equal(HOME_SERVICE_DRAFTS.find((service) => service.id === 'srv-false-ceiling')?.category, 'Renovation');
});


test('AC service drafts cover window and split cleaning, repair, gas filling, foam-jet and installation', () => {
  const names = new Set(HOME_SERVICE_DRAFTS.filter((service) => service.category === 'AC Services').map((service) => service.name));
  for (const requiredName of [
    'Window AC Cleaning',
    'Split AC Cleaning',
    'Window AC Repair',
    'Split AC Repair',
    'AC Gas Filling (1–5 ACs)',
    'AC Foam-Jet Cleaning (1–5 ACs)',
    'Window AC Installation & Uninstallation',
    'Split AC Installation & Uninstallation',
  ]) {
    assert.ok(names.has(requiredName), `Missing AC service draft: ${requiredName}`);
  }
});


test('maintenance, renovation and construction drafts cover the approved service scope', () => {
  const names = new Set(HOME_SERVICE_DRAFTS.map((service) => service.name));
  for (const requiredName of [
    'Home Deep Cleaning',
    'Masonry Work',
    'Welding Work',
    'Full Home & Office Remodeling',
    'Kitchen & Bathroom Renovation',
    'Waterproofing & Seepage Solutions',
    'POP Work & False Ceiling',
    'Turnkey Home & Commercial Construction',
    'Civil & RCC Structural Work',
    'Brickwork, Plastering & Foundation',
    'Boundary Wall & Flooring',
  ]) {
    assert.ok(names.has(requiredName), `Missing requirement-derived draft: ${requiredName}`);
  }
});


test('every unpublished service draft is reachable from the navigation submenu', async () => {
  const { readFile } = await import('node:fs/promises');
  const navbarSource = await readFile(new URL('../src/components/layout/Navbar.tsx', import.meta.url), 'utf8');
  const submenuStart = navbarSource.indexOf('const serviceSubcategories:');
  const submenuEnd = navbarSource.indexOf('\n  };', submenuStart);

  assert.notEqual(submenuStart, -1, 'Navbar must define its service subcategories');
  assert.notEqual(submenuEnd, -1, 'Navbar service subcategories must be closed');
  const submenuSource = navbarSource.slice(submenuStart, submenuEnd);
  const menuServiceNames = new Set(
    [...submenuSource.matchAll(/'([^']+)'/g)].map((match) => match[1]),
  );

  for (const service of HOME_SERVICE_DRAFTS) {
    assert.ok(
      menuServiceNames.has(service.name),
      `Draft service is missing from navigation: ${service.name}`,
    );
  }
});


test('navigation search includes nested service menu items without exposing unpublished drafts as service results', async () => {
  const { readFile } = await import('node:fs/promises');
  const navbarSource = await readFile(new URL('../src/components/layout/Navbar.tsx', import.meta.url), 'utf8');

  assert.ok(navbarSource.includes('const subcategoryMatches = Object.entries(serviceSubcategories)'));
  assert.ok(navbarSource.includes('!publishedServiceNames.has(child.trim().toLowerCase())'));
  assert.ok(navbarSource.includes('subcategoryMatches.map(({ parentId, category, child })'));
  assert.ok(navbarSource.includes('handleCategoryClick(parentId, category, child)'));
});


test('site search suggestions announce result updates to assistive technology', async () => {
  const { readFile } = await import('node:fs/promises');
  const navbarSource = await readFile(new URL('../src/components/layout/Navbar.tsx', import.meta.url), 'utf8');

  assert.match(navbarSource, /id="klickkar-search-results"[^>]*aria-live="polite"[^>]*aria-atomic="true"/);
});


test('published service search navigation dispatches hashchange for mounted views', async () => {
  const { readFile } = await import('node:fs/promises');
  const navbarSource = await readFile(new URL('../src/components/layout/Navbar.tsx', import.meta.url), 'utf8');

  assert.ok(navbarSource.includes("window.history.pushState(null, '', `#service/${encodeURIComponent(service.id)}`); window.dispatchEvent(new Event('hashchange'))"));
});


test('service detail navigation notifies mounted views when opening and leaving a detail page', async () => {
  const { readFile } = await import('node:fs/promises');
  const detailSource = await readFile(new URL('../src/components/public/ServiceDetailView.tsx', import.meta.url), 'utf8');

  assert.ok(detailSource.includes("window.history.pushState(null, '', `#service/${encodeURIComponent(id)}`);"));
  assert.ok(detailSource.includes("window.dispatchEvent(new Event('hashchange'));"));
  assert.ok(detailSource.includes("window.history.replaceState(null, '', window.location.pathname + window.location.search);"));
});


test('unpublished service category navigation resolves to its category listing', async () => {
  const { readFile } = await import('node:fs/promises');
  const contextSource = await readFile(new URL('../src/context/AppContext.tsx', import.meta.url), 'utf8');
  const navbarSource = await readFile(new URL('../src/components/layout/Navbar.tsx', import.meta.url), 'utf8');
  const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');

  assert.ok(contextSource.includes("return `services-category:${decodeURIComponent(hash.slice('#services-category/'.length))}`;"));
  assert.ok(navbarSource.includes("setActiveNav(`services-category:${fallbackCategory.trim()}`);"));
  assert.ok(appSource.includes("activeNav.startsWith('services-category:')"));
  assert.ok(appSource.includes("<ServiceDetailView categoryKey={activeNav.slice('services-category:'.length)} />"));
});


test('browser back from a service category restores the services overview', async () => {
  const { readFile } = await import('node:fs/promises');
  const contextSource = await readFile(new URL('../src/context/AppContext.tsx', import.meta.url), 'utf8');

  assert.ok(contextSource.includes("activeNav.startsWith('service:') || activeNav.startsWith('services-category:')"));
  assert.ok(contextSource.includes("window.addEventListener('popstate', syncHashRoute)"));
});


test('service detail back navigation restores its parent category listing', async () => {
  const { readFile } = await import('node:fs/promises');
  const detailSource = await readFile(new URL('../src/components/public/ServiceDetailView.tsx', import.meta.url), 'utf8');

  assert.ok(detailSource.includes("const categoryRoute = `#services-category/${encodeURIComponent(service.category)}`;"));
  assert.ok(detailSource.includes("setActiveNav(`services-category:${service.category}`);"));
  assert.ok(detailSource.includes("setActiveNav('services');"));
});
