import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

test('desktop sidebar is outside the sticky blurred header and fills the remaining viewport', async () => {
  const source = await readFile(new URL('../src/components/layout/Navbar.tsx', import.meta.url), 'utf8');
  const headerEnd = source.indexOf('</header>');
  const sidebarStart = source.indexOf('<aside aria-label="Primary sidebar navigation"');
  assert.ok(headerEnd >= 0 && sidebarStart > headerEnd, 'fixed sidebar must be a sibling of the sticky header');
  const sidebarEnd = source.indexOf('</aside>', sidebarStart);
  const sidebar = source.slice(sidebarStart, sidebarEnd);
  assert.match(sidebar, /top-\[13\.5rem\]/);
  assert.match(sidebar, /h-\[calc\(100dvh-13\.5rem\)\]/);
  assert.match(sidebar, /overflow-y-auto/);
});
