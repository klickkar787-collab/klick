import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

test('responsive sidebar is outside the sticky header and fills the desktop viewport', async () => {
  const source = await readFile(new URL('../src/components/layout/Navbar.tsx', import.meta.url), 'utf8');
  const headerEnd = source.indexOf('</header>');
  const sidebarStart = source.indexOf('id="klickkar-primary-sidebar"');
  assert.ok(headerEnd >= 0 && sidebarStart > headerEnd, 'fixed sidebar must be a sibling of the sticky header');
  const asideStart = source.lastIndexOf('<aside', sidebarStart);
  const sidebarEnd = source.indexOf('</aside>', sidebarStart);
  const sidebar = source.slice(asideStart, sidebarEnd);
  assert.match(sidebar, /top-\[13\.5rem\]/);
  assert.match(sidebar, /h-\[calc\(100dvh-13\.5rem\)\]/);
  assert.match(sidebar, /overflow-y-auto/);
  assert.match(sidebar, /-translate-x-full lg:translate-x-0/);
  assert.match(sidebar, /ASSETS\.logoWide/);
  assert.match(sidebar, /klickkar-sidebar-search/);
  assert.match(sidebar, /sidebarFilteredNavItems/);
});

test('sidebar has a floating desktop collapse control and accessible navigation tooltips', async () => {
  const source = await readFile(new URL('../src/components/layout/Navbar.tsx', import.meta.url), 'utf8');
  assert.match(source, /setSidebarCollapsed\(\(value\) => !value\)/);
  assert.match(source, /aria-label=\{sidebarCollapsed \? 'Expand sidebar navigation' : 'Collapse sidebar navigation'\}/);
  assert.match(source, /title=\{sidebarCollapsed \? item\.label : undefined\}/);
  assert.match(source, /aria-controls="klickkar-primary-sidebar"/);
});

test('sidebar search reveals matching categories and matching subcategories immediately', async () => {
  const source = await readFile(new URL('../src/components/layout/Navbar.tsx', import.meta.url), 'utf8');
  assert.match(source, /const searchTerm = sidebarSearchQuery\.trim\(\)\.toLowerCase\(\)/);
  assert.match(source, /Boolean\(searchTerm\) \|\| openCategoryDropdown === item\.id/);
  assert.match(source, /allCategories\.filter\(\(category\)/);
  assert.match(source, /child\.toLowerCase\(\)\.includes\(searchTerm\)/);
  assert.match(source, /categories\.length > 0 && !sidebarCollapsed/);
});

test('large site search is positioned beside the booking CTA and remains full-width on mobile', async () => {
  const source = await readFile(new URL('../src/components/layout/Navbar.tsx', import.meta.url), 'utf8');
  const searchIndex = source.indexOf('id="klickkar-site-search"');
  const bookingIndex = source.indexOf('Book / Get Quote');
  const searchLayout = source.slice(source.lastIndexOf('Large site-wide search', searchIndex), bookingIndex);
  assert.ok(searchIndex >= 0 && bookingIndex > searchIndex, 'search must appear before the booking CTA in the main bar');
  assert.match(searchLayout, /md:flex-1/);
  assert.match(searchLayout, /md:min-w-\\\[300px\\\]/);
  assert.match(searchLayout, /lg:min-w-\\\[420px\\\]/);
  assert.match(searchLayout, /order-3 w-full/);
  assert.match(searchLayout, /h-16/);
  assert.match(searchLayout, /text-xl/);
  assert.match(source, /flex min-h-24 flex-wrap items-center justify-between gap-3 py-3/);
  assert.doesNotMatch(source, /border-t border-blue-100 bg-gradient-to-r from-blue-50 via-slate-50 to-cyan-50/);
});
