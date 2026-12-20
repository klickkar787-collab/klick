import assert from 'node:assert/strict';
import test from 'node:test';

import { createChatRateLimiter } from '../src/server/chatRateLimit.ts';

function requestFor(ip: string) {
  return { ip, socket: { remoteAddress: ip } } as unknown as Parameters<ReturnType<typeof createChatRateLimiter>>[0];
}

test('public AI chat allows 30 requests and rate-limits the 31st from one client', () => {
  const isLimited = createChatRateLimiter();
  const request = requestFor('203.0.113.240');
  for (let attempt = 1; attempt <= 30; attempt += 1) {
    assert.equal(isLimited(request), false, `request ${attempt} should be allowed`);
  }
  assert.equal(isLimited(request), true);
  assert.equal(isLimited(request), true);
});

test('public AI chat tracks rate limits independently by client IP', () => {
  const isLimited = createChatRateLimiter();
  const firstClient = requestFor('203.0.113.241');
  const secondClient = requestFor('203.0.113.242');
  for (let attempt = 0; attempt < 30; attempt += 1) {
    assert.equal(isLimited(firstClient), false);
  }
  assert.equal(isLimited(firstClient), true);
  assert.equal(isLimited(secondClient), false);
});

test('public AI chat resets a client counter after the ten-minute window expires', () => {
  let now = 1_000;
  const isLimited = createChatRateLimiter(() => now);
  const request = requestFor('203.0.113.243');
  for (let attempt = 0; attempt < 30; attempt += 1) {
    assert.equal(isLimited(request), false);
  }
  assert.equal(isLimited(request), true);
  now += 10 * 60 * 1000;
  assert.equal(isLimited(request), false);
});


test('chat limiter fails closed for new IPs when the active-entry capacity is full', () => {
  const isLimited = createChatRateLimiter(Date.now, 2);
  const first = requestFor('203.0.113.50');
  const second = requestFor('203.0.113.51');
  const third = requestFor('203.0.113.52');
  assert.equal(isLimited(first), false);
  assert.equal(isLimited(second), false);
  assert.equal(isLimited(third), true);
  assert.equal(isLimited(first), false);
});
