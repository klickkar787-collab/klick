import assert from 'node:assert/strict';
import test from 'node:test';
import { applySecurityHeaders, noStore } from '../src/server/securityHeaders.ts';

function collectHeaders(isSecure: boolean): Map<string, string> {
  const headers = new Map<string, string>();
  const response = {
    setHeader(name: string, value: string | number | readonly string[]) {
      headers.set(name, String(value));
      return response;
    },
  };
  applySecurityHeaders(response as unknown as Parameters<typeof applySecurityHeaders>[0], isSecure);
  return headers;
}

test('security headers are set for every response without forcing HTTPS in development', () => {
  const headers = collectHeaders(false);
  assert.equal(headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(headers.get('X-Frame-Options'), 'DENY');
  assert.equal(headers.get('Referrer-Policy'), 'strict-origin-when-cross-origin');
  assert.equal(headers.get('X-Permitted-Cross-Domain-Policies'), 'none');
  assert.equal(headers.get('Permissions-Policy'), 'camera=(), microphone=(), geolocation=()');
  assert.equal(headers.has('Strict-Transport-Security'), false);
  assert.match(headers.get('Content-Security-Policy-Report-Only') || '', /default-src 'self'/);
});

test('report-only CSP allows known frontend dependencies without enforcing a breaking policy', () => {
  const headers = collectHeaders(false);
  const csp = headers.get('Content-Security-Policy-Report-Only') || '';
  assert.match(csp, /https:\/\/sdk\.cashfree\.com/);
  assert.match(csp, /https:\/\/fonts\.googleapis\.com/);
  assert.match(csp, /https:\/\/fonts\.gstatic\.com/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /report-uri \/api\/security\/csp-report/);
  assert.doesNotMatch(csp, /upgrade-insecure-requests/);
});

test('HSTS is set only when the request is confirmed secure', () => {
  const headers = collectHeaders(true);
  assert.equal(headers.get('Strict-Transport-Security'), 'max-age=15552000');
});


test('private response middleware disables browser and intermediary caching', () => {
  const headers = new Map<string, string>();
  const response = {
    setHeader(name: string, value: string | number | readonly string[]) {
      headers.set(name, String(value));
      return response;
    },
  };
  let continued = false;
  noStore({} as never, response as never, (() => { continued = true; }) as never);
  assert.equal(headers.get('Cache-Control'), 'no-store');
  assert.equal(continued, true);
});
