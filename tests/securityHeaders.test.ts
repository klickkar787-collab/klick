import assert from 'node:assert/strict';
import test from 'node:test';
import { applySecurityHeaders } from '../src/server/securityHeaders.ts';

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
  assert.equal(headers.has('Strict-Transport-Security'), false);
});

test('HSTS is set only when the request is confirmed secure', () => {
  const headers = collectHeaders(true);
  assert.equal(headers.get('Strict-Transport-Security'), 'max-age=15552000');
});
