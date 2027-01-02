import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const readNavbar = () => readFile(new URL('../src/components/layout/Navbar.tsx', import.meta.url), 'utf8');

test('responsive sidebar is outside the sticky header and fills the remaining desktop viewport', async () => {
  const source = await readNavbar();
  const headerEnd = source.indexOf('</header>');
  const sidebarStart = source.indexOf('id="klickkar-primary-sidebar"');
  assert.ok(headerEnd >= 0 && sidebarStart > headerEnd, 'fixed sidebar must be a sibling of the sticky header');
  const asideStart = source.lastIndexOf('<aside', sidebarStart);
  const sidebarEnd = source.indexOf('</aside>', sidebarStart);
  const sidebar = source.slice(asideStart, sidebarEnd);

  assert.ok(sidebar.includes('lg:top-[13.5rem]'));
  assert.ok(sidebar.includes('lg:h-[calc(100dvh-13.5rem)]'));
  assert.ok(sidebar.includes('overflow-y-auto'));
  assert.ok(sidebar.includes('-translate-x-full lg:translate-x-0'));
  assert.ok(sidebar.includes('ASSETS.logoWide'));
  assert.ok(sidebar.includes('klickkar-sidebar-search'));
  assert.ok(sidebar.includes('sidebarFilteredNavItems'));
});

test('sidebar has a floating desktop collapse control and accessible navigation tooltips', async () => {
  const source = await readNavbar();
  assert.ok(source.includes('setSidebarCollapsed((value) => !value)'));
  assert.ok(source.includes("aria-label={sidebarCollapsed ? 'Expand sidebar navigation' : 'Collapse sidebar navigation'}"));
  assert.ok(source.includes('title={sidebarCollapsed ? item.label : undefined}'));
  assert.ok(source.includes('aria-controls="klickkar-primary-sidebar"'));
});

test('sidebar search reveals matching categories and matching subcategories immediately', async () => {
  const source = await readNavbar();
  assert.ok(source.includes('const searchTerm = sidebarSearchQuery.trim().toLowerCase();'));
  assert.ok(source.includes('Boolean(searchTerm) || openCategoryDropdown === item.id'));
  assert.ok(source.includes('allCategories.filter((category) =>'));
  assert.ok(source.includes('child.toLowerCase().includes(searchTerm)'));
  assert.ok(source.includes('categories.length > 0 && expanded && !sidebarCollapsed'));
});

test('compact site search is capped in width on desktop and mobile', async () => {
  const source = await readNavbar();
  const searchIndex = source.indexOf('id="klickkar-site-search"');
  const bookingIndex = source.indexOf('Book / Get Quote');
  const searchLayout = source.slice(source.lastIndexOf('Compact site-wide search', searchIndex), bookingIndex);

  assert.ok(searchIndex >= 0 && bookingIndex > searchIndex, 'search must appear before the booking CTA in the main bar');
  assert.ok(searchLayout.includes('md:flex-none'));
  assert.ok(searchLayout.includes('md:ml-auto'), 'search should align beside the booking CTA at the right edge on desktop');
  assert.ok(searchLayout.includes('md:w-[clamp(13rem,26vw,19rem)]'));
  assert.ok(searchLayout.includes('max-w-[19rem]'));
  assert.ok(searchLayout.includes('order-3 mx-auto h-[38px] w-full'));
  assert.ok(searchLayout.includes('h-[38px]'));
  assert.ok(searchLayout.includes('text-sm font-medium'));
  assert.ok(searchLayout.includes('h-4 w-4 shrink-0'));
  assert.ok(!searchLayout.includes('md:flex-1'));
  assert.ok(!searchLayout.includes('lg:min-w-[420px]'));
  assert.ok(source.includes('flex min-h-[54px] flex-wrap items-center justify-between gap-1.5 py-1 sm:min-h-[78px]'));
  assert.ok(source.includes('h-[45px] w-[160px] max-w-[160px] object-contain object-left sm:h-[70px] sm:w-[250px] sm:max-w-[250px]'));
});

test('mobile drawer manages keyboard focus and removes closed navigation from the tab order', async () => {
  const source = await readNavbar();

  assert.ok(source.includes('const sidebarRef = useRef<HTMLElement>(null);'));
  assert.ok(source.includes("window.matchMedia('(min-width: 1024px)')"));
  assert.ok(source.includes('aria-hidden={!mobileMenuOpen && !isDesktopViewport}'));
  assert.ok(source.includes('inert={!mobileMenuOpen && !isDesktopViewport}'));
  assert.ok(source.includes("event.key !== 'Tab' || !mobileMenuOpen"));
  assert.ok(source.includes('initialFocus?.focus({ preventScroll: true })'));
  assert.ok(source.includes('(event.shiftKey ? last : first).focus()'));
  assert.ok(source.includes('mobileMenuToggleRef.current?.focus()'));
});

test('mobile drawer focus containment is disabled across desktop breakpoints and restored on mobile', async () => {
  const source = await readNavbar();

  assert.ok(source.includes('setIsDesktopViewport(desktop);'));
  assert.ok(source.includes('setMobileMenuOpen(false);'));
  assert.ok(source.includes("event.key !== 'Tab' || !mobileMenuOpen || isDesktopViewport"));
  assert.ok(source.includes('if (mobileMenuOpen && !isDesktopViewport)'));
  assert.ok(source.includes('focusWasInSidebar || focusWasOnDesktopCollapseControl'));
  assert.ok(source.includes('mobileMenuToggleRef.current?.focus({ preventScroll: true })'));
  assert.ok(source.includes('}, [mobileMenuOpen, isDesktopViewport]);'));
});

test('desktop-collapsed sidebar restores full category navigation when returning to mobile', async () => {
  const source = await readNavbar();
  const mobileBreakpoint = source.indexOf('if (!desktop) {');
  const mobileReset = source.indexOf('setSidebarCollapsed(false);', mobileBreakpoint);
  const focusRestore = source.indexOf('const activeElement = document.activeElement;', mobileBreakpoint);
  assert.ok(mobileReset >= 0 && mobileReset < focusRestore,
    'The collapsed desktop rail must reset before the mobile focus-restoration path.');
  assert.ok(source.includes('categories.length > 0 && !sidebarCollapsed'),
    'Category disclosure controls must be available after the reset.');
});

test('global search and portal login overlays close when pointer interaction occurs outside each overlay', async () => {
  const source = await readNavbar();
  assert.ok(source.includes('const portalDropdownRef = useRef<HTMLDivElement>(null);'));
  assert.ok(source.includes('const siteSearchRef = useRef<HTMLDivElement>(null);'));
  assert.ok(source.includes("document.addEventListener('pointerdown', handleOutsidePointerDown, true)"));
  assert.ok(source.includes("document.removeEventListener('pointerdown', handleOutsidePointerDown, true)"));
  assert.ok(source.includes('if (!siteSearchRef.current?.contains(event.target)) setShowSearchResults(false);'));
  assert.ok(source.includes('if (!portalDropdownRef.current?.contains(event.target)) setShowPortalDropdown(false);'));
});


test('portal login disclosure exposes its expanded state and controlled options to assistive technology', async () => {
  const source = await readNavbar();
  assert.ok(source.includes('aria-haspopup="true"'));
  assert.ok(source.includes('aria-expanded={showPortalDropdown}'));
  assert.ok(source.includes('aria-controls="klickkar-portal-login-menu"'));
  assert.ok(source.includes('id="klickkar-portal-login-menu" role="group" aria-label="Portal login options"'));
});
