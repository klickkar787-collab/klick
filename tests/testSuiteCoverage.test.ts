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

test('authenticated staging smoke runs each configured role session independently', async () => {
  const [workflow, smokeScript] = await Promise.all([
    readFile(new URL('../.github/workflows/staging-browser-smoke.yml', import.meta.url), 'utf8'),
    readFile(new URL('../scripts/staging-authenticated-readonly-smoke.mjs', import.meta.url), 'utf8'),
  ]);

  assert.match(
    workflow,
    /if \[ -n "\$ADMIN_TOKEN" \] \|\| \[ -n "\$CUSTOMER_TOKEN" \] \|\| \[ -n "\$PROVIDER_TOKEN" \]; then/,
    'Any configured role secret must enable authenticated read-only QA.',
  );
  assert.match(
    smokeScript,
    /roleSessions\.length > 0/,
    'The smoke script must accept one or more configured role sessions.',
  );
  assert.match(
    smokeScript,
    /\.filter\(\(session\) => typeof session\.token === 'string' && session\.token\.length > 0\)/,
    'Only roles with configured non-empty session tokens should run.',
  );
  assert.doesNotMatch(smokeScript, /roleSessions\.length,\s*3/,
    'The smoke script must not require all three role sessions at once.');
});
