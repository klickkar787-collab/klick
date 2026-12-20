import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const outputDirectory = path.resolve('dist');

// Stable IDs that only belong to local demo records. Keep personal-looking
// fixture fields out of this guard and its logs.
const forbiddenFixtureMarkers = [
  'KK-BK-2026-089',
  'bk-101',
  'bk-102',
  'quot-101',
  'inv-101',
  'prov-1',
  'off-1',
  'ai-sess-01',
  'BKRPS9811A',
];

async function collectAssets(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collectAssets(fullPath));
    else if (/\.(?:html|js|mjs|css)$/i.test(entry.name)) files.push(fullPath);
  }
  return files;
}

const assets = await collectAssets(outputDirectory);
if (assets.length === 0) throw new Error('No production client assets were found to inspect.');

const leakedAssets = new Set();
for (const asset of assets) {
  const content = await readFile(asset, 'utf8');
  if (forbiddenFixtureMarkers.some((marker) => content.includes(marker))) {
    leakedAssets.add(path.relative(outputDirectory, asset));
  }
}

if (leakedAssets.size > 0) {
  console.error('Production client bundle contains protected demo-fixture identifiers in:');
  for (const asset of leakedAssets) console.error(` - ${asset}`);
  process.exitCode = 1;
} else {
  console.log(`Production client bundle passed the demo-fixture scan (${assets.length} assets checked).`);
}
