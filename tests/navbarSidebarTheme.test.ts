import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

test('desktop sidebar uses branded navy accordion with full-width aligned category panels', async () => {
 const source = await readFile(new URL('../src/components/layout/Navbar.tsx', import.meta.url), 'utf8');
 const start = source.indexOf('aria-label="Primary sidebar navigation"');
 const end = source.indexOf('</aside>', start);
 const sidebar = source.slice(start, end);
 assert.match(sidebar, /bg-slate-950/);\n assert.match(sidebar, /w-64 flex-col/);
 assert.match(sidebar, /bg-blue-600/);
 assert.match(sidebar, /w-full min-w-0 rounded-xl border border-slate-800 bg-slate-900/);
 assert.match(sidebar, /aria-expanded=\{expanded\}/);
 assert.match(sidebar, /block min-h-9 w-full rounded-lg/);
 assert.doesNotMatch(sidebar, /ml-4 mt-1 min-w-0 space-y-0\.5/);
});
