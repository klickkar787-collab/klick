import assert from 'node:assert/strict';
import test from 'node:test';

import {
  configureHttpServerTimeouts,
  HTTP_HEADERS_TIMEOUT_MS,
  HTTP_KEEP_ALIVE_TIMEOUT_MS,
} from '../src/server/httpServerConfig.ts';

test('HTTP server timeouts leave a safe gap between keep-alive and headers windows', () => {
  const server = { keepAliveTimeout: 5_000, headersTimeout: 60_000 };

  configureHttpServerTimeouts(server);

  assert.equal(server.keepAliveTimeout, 65_000);
  assert.equal(server.headersTimeout, 66_000);
  assert.equal(server.keepAliveTimeout, HTTP_KEEP_ALIVE_TIMEOUT_MS);
  assert.equal(server.headersTimeout, HTTP_HEADERS_TIMEOUT_MS);
  assert.ok(server.headersTimeout > server.keepAliveTimeout);
});
