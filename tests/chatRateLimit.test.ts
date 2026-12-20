import assert from 'node:assert/strict';
import test from 'node:test';

import { isChatRateLimited } from '../src/server/chatRateLimit.ts';

function requestFor(ip: string) {
  return { ip, socket: { remoteAddress: ip } } as unknown as Parameters<typeof isChatRateLimited>[0];
}

test('public AI chat allows 30 requests and rate-limits the 31st from one client', () => {
  const request = requestFor('203.0.113.240');
  for (let attempt = 1; attempt <= 30; attempt += 1) {
    assert.equal(isChatRateLimited(request), false, `request ${attempt} should be allowed`);
  }
  assert.equal(isChatRateLimited(request), true);
  assert.equal(isChatRateLimited(request), true);
});

test('public AI chat tracks rate limits independently by client IP', () => {
  const firstClient = requestFor('203.0.113.241');
  const secondClient = requestFor('203.0.113.242');
  for (let attempt = 0; attempt < 30; attempt += 1) {
    assert.equal(isChatRateLimited(firstClient), false);
  }
  assert.equal(isChatRateLimited(firstClient), true);
  assert.equal(isChatRateLimited(secondClient), false);
});
