import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import type { Pool } from 'pg';
import { createCspReportRouter, sanitizeCspReport } from '../src/server/cspReportRoutes.ts';
import { apiBodyParserError } from '../src/server/apiBodyParserError.ts';

test('CSP report sanitization drops full paths, query strings and source snippets', () => {
  const reports = sanitizeCspReport({
    'csp-report': {
      'effective-directive': 'img-src',
      disposition: 'report',
      'status-code': 200,
      'blocked-uri': 'https://images.example.test/private/photo.png?token=secret',
      'document-uri': 'https://klickkar.com/account?email=private@example.test',
      'source-file': 'https://klickkar.com/assets/app.js?session=secret',
      'script-sample': 'private script contents',
    },
  });
  assert.deepEqual(reports, [{
    directive: 'img-src',
    disposition: 'report',
    statusCode: 200,
    blockedUri: 'https://images.example.test',
  }]);
});

test('CSP report sanitization accepts modern Reporting API camelCase fields', () => {
  const reports = sanitizeCspReport([{
    type: 'csp-violation',
    age: 12,
    url: 'https://klickkar.com/private/page?session=secret',
    body: {
      effectiveDirective: 'connect-src',
      disposition: 'report',
      statusCode: 200,
      blockedURL: 'https://api.example.test/private/path?token=secret',
      sourceFile: 'https://klickkar.com/assets/private.js',
    },
  }]);
  assert.deepEqual(reports, [{
    directive: 'connect-src',
    disposition: 'report',
    statusCode: 200,
    blockedUri: 'https://api.example.test',
  }]);
});

test('CSP report endpoint accepts legacy report bodies and does not cache responses', async () => {
  const pool = {
    query: async () => ({ rows: [{ hit_count: 1 }], rowCount: 1 }),
  } as unknown as Pool;
  const app = express();
  app.use('/api/security/csp-report', createCspReportRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start CSP report test server');
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/security/csp-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/csp-report' },
      body: JSON.stringify({ 'csp-report': { 'effective-directive': 'script-src', 'blocked-uri': 'inline' } }),
    });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('CSP report endpoint enforces its 16 KB body limit before the general API parser', async () => {
  const pool = {
    query: async () => ({ rows: [{ hit_count: 1 }], rowCount: 1 }),
  } as unknown as Pool;
  const app = express();
  // Match production middleware order: the CSP-specific parser must run before the 320 KB parser.
  app.use('/api/security/csp-report', createCspReportRouter(pool));
  app.use(express.json({ limit: '320kb' }));
  app.use(apiBodyParserError);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start CSP report test server');
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/security/csp-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/csp-report' },
      body: JSON.stringify({ 'csp-report': { 'effective-directive': 'script-src', padding: 'x'.repeat(20_000) } }),
    });
    assert.equal(response.status, 413);
    assert.deepEqual(await response.json(), { error: 'Request body is too large.' });
    assert.equal(response.headers.get('cache-control'), 'no-store');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

