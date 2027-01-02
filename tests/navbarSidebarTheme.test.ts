import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const readNavbar = () => readFile(new URL('../src/components/layout/Navbar.tsx', import.meta.url), 'utf8');

test('desktop sidebar uses branded navy accordion with full-width aligned category panels', async () => {
  const source = await readNavbar();
  const start = source.indexOf('aria-label="Primary sidebar navigation"');
  const end = source.indexOf('</aside>', start);
  const sidebar = source.slice(start, end);

  assert.ok(sidebar.includes('bg-slate-950'));
  assert.ok(sidebar.includes('w-64 flex-col'));
  assert.ok(sidebar.includes('bg-blue-600'));
  assert.ok(sidebar.includes('w-full min-w-0 rounded-xl border border-slate-800 bg-slate-900/90'));
  assert.ok(sidebar.includes('aria-expanded={expanded}'));
  assert.ok(sidebar.includes('block min-h-9 w-full rounded-lg'));
  assert.ok(!sidebar.includes('ml-4 mt-1 min-w-0 space-y-0.5'));
});

test('KlickKar header uses the wide logo, branded search field and aligned booking action', async () => {
  const source = await readNavbar();
  assert.ok(source.includes('src={ASSETS.logoWide}'));
  assert.ok(source.includes('h-[45px] w-[160px] max-w-[160px] object-contain object-left sm:h-[70px] sm:w-[250px] sm:max-w-[250px]'));
  assert.ok(source.includes('h-[38px] w-full max-w-[19rem] rounded-lg bg-gradient-to-r from-blue-700 via-blue-600 to-cyan-500'));
  assert.ok(source.includes('max-w-[19rem]'));
  assert.ok(source.includes('md:w-[clamp(13rem,26vw,19rem)]'));
  assert.ok(source.includes('md:ml-auto'), 'site search should sit beside the booking CTA on desktop');
  assert.ok(source.includes('h-full min-w-0 flex-1'));
  assert.ok(source.includes('Search services or properties...'));
  assert.ok(source.includes('Book / Get Quote'));
  assert.ok(source.includes('bg-gradient-to-r from-blue-700 to-blue-600'));
  assert.ok(source.includes('hover:from-blue-800 hover:to-blue-700'));
});
