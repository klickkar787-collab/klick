import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const outputDirectory = path.resolve('dist');

// Stable identifiers from operational demo records, grouped for diagnosis.
// Avoid personal-looking fixture fields in both this list and CI output.
const forbiddenFixtureGroups = [
  { category: 'booking', markers: ['KK-BK-2026-089', 'bk-101', 'bk-102'] },
  { category: 'quotation', markers: ['quot-101'] },
  { category: 'invoice', markers: ['inv-101'] },
  { category: 'provider', markers: ['prov-1', 'BKRPS9811A', 'rajesh.fab@klickkar.com'] },
  { category: 'AI chat session', markers: ['ai-sess-01'] },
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

const leaks = [];
for (const asset of assets) {
  const content = await readFile(asset, 'utf8');
  for (const group of forbiddenFixtureGroups) {
    if (group.markers.some((marker) => content.includes(marker))) {
      leaks.push({ asset: path.relative(outputDirectory, asset), category: group.category });
    }
  }
}

if (leaks.length > 0) {
  console.error('Production client bundle contains protected demo-fixture categories:');
  for (const leak of leaks) console.error(` - ${leak.category}: ${leak.asset}`);
  process.exitCode = 1;
} else {
  console.log(`Production client bundle passed the demo-fixture scan (${assets.length} assets checked).`);
}
