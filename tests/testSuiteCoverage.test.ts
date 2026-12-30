import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';

test('npm test registers every test suite in the repository', async () => {
  const [packageContents, testDirectoryEntries] = await Promise.all([
    readFile(new URL('../package.json', import.meta.url), 'utf8'),
    readdir(new URL('./', import.meta.url)),
  ]);
  const packageJson = JSON.parse(packageContents) as {
    scripts?: { test?: string };
  };
  const testCommand = packageJson.scripts?.test;

  assert.equal(typeof testCommand, 'string', 'package.json must define npm test');

  const registeredSuites = testCommand!.split(' ')
    .filter((argument) => argument.startsWith('tests/') && argument.endsWith('.test.ts'))
    .map((argument) => argument.slice('tests/'.length))
    .sort();
  const discoveredSuites = testDirectoryEntries
    .filter((entry) => entry.endsWith('.test.ts'))
    .sort();

  assert.deepEqual(
    registeredSuites,
    discoveredSuites,
    'Every tests/*.test.ts file must be included exactly once in the npm test script.',
  );
});
