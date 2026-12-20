import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const outputDirectory = path.resolve('dist');
const forbiddenFixtureMarkers = [
  'KK-BK-2026-089',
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
const leaks = [];
for (const asset of assets) {
  const content = await readFile(asset, 'utf8');
  for (const marker of forbiddenFixtureMarkers) {
    if (content.includes(marker)) leaks.push({ asset: path.relative(outputDirectory, asset), marker });
  }
}

if (leaks.length) {
  for (const leak of leaks) {
    console.error(`Production client bundle contains demo fixture marker "${leak.marker}" in ${leak.asset}`);
  }
  process.exitCode = 1;
} else {
  console.log('Production client bundle contains no protected operational demo fixture markers.');
}
