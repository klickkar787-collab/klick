import assert from 'node:assert/strict';
import test from 'node:test';

import { createAuthRateLimiters } from '../src/server/authRateLimit.ts';

function requestFor(ip: string) {
  return { ip, socket: { remoteAddress: ip } } as unknown as Parameters<
    ReturnType<typeof createAuthRateLimiters>['isLoginRateLimited']
  >[0];
}

test('login limiter allows ten attempts and blocks the eleventh', () => {
  const limiters = createAuthRateLimiters();
  const request = requestFor('203.0.113.10');
  for (let attempt = 0; attempt < 10; attempt += 1) {
    assert.equal(limiters.isLoginRateLimited(request), false);
  }
  assert.equal(limiters.isLoginRateLimited(request), true);
});

test('registration limiter allows five attempts and blocks the sixth', () => {
  const limiters = createAuthRateLimiters();
  const request = requestFor('203.0.113.11');
  for (let attempt = 0; attempt < 5; attempt += 1) {
    assert.equal(limiters.isRegistrationRateLimited(request), false);
  }
  assert.equal(limiters.isRegistrationRateLimited(request), true);
});

test('login and registration counters are independent', () => {
  const limiters = createAuthRateLimiters();
  const request = requestFor('203.0.113.12');
  for (let attempt = 0; attempt < 10; attempt += 1) {
    assert.equal(limiters.isLoginRateLimited(request), false);
  }
  assert.equal(limiters.isLoginRateLimited(request), true);
  assert.equal(limiters.isRegistrationRateLimited(request), false);
});

test('auth rate limits are isolated by client IP', () => {
  const limiters = createAuthRateLimiters();
  const firstClient = requestFor('203.0.113.13');
  const secondClient = requestFor('203.0.113.14');
  for (let attempt = 0; attempt < 10; attempt += 1) {
    assert.equal(limiters.isLoginRateLimited(firstClient), false);
  }
  assert.equal(limiters.isLoginRateLimited(firstClient), true);
  assert.equal(limiters.isLoginRateLimited(secondClient), false);
});

test('login limiter resets after fifteen minutes and registration after sixty minutes', () => {
  let now = 1_000;
  const limiters = createAuthRateLimiters(() => now);
  const request = requestFor('203.0.113.15');
  for (let attempt = 0; attempt < 10; attempt += 1) {
    assert.equal(limiters.isLoginRateLimited(request), false);
  }
  assert.equal(limiters.isLoginRateLimited(request), true);
  now += 15 * 60 * 1000;
  assert.equal(limiters.isLoginRateLimited(request), false);

  for (let attempt = 0; attempt < 5; attempt += 1) {
    assert.equal(limiters.isRegistrationRateLimited(request), false);
  }
  assert.equal(limiters.isRegistrationRateLimited(request), true);
  now += 60 * 60 * 1000;
  assert.equal(limiters.isRegistrationRateLimited(request), false);
});

test('successful login can clear only the login counter for that IP', () => {
  const limiters = createAuthRateLimiters();
  const request = requestFor('203.0.113.16');
  for (let attempt = 0; attempt < 10; attempt += 1) {
    assert.equal(limiters.isLoginRateLimited(request), false);
  }
  for (let attempt = 0; attempt < 5; attempt += 1) {
    assert.equal(limiters.isRegistrationRateLimited(request), false);
  }
  assert.equal(limiters.isLoginRateLimited(request), true);
  assert.equal(limiters.isRegistrationRateLimited(request), true);
  limiters.clearLoginRateLimit(request);
  assert.equal(limiters.isLoginRateLimited(request), false);
  assert.equal(limiters.isRegistrationRateLimited(request), true);
});


test('auth limiter fails closed for new IPs when the active-entry capacity is full', () => {
  const limiters = createAuthRateLimiters(Date.now, 2);
  const first = requestFor('203.0.113.30');
  const second = requestFor('203.0.113.31');
  const third = requestFor('203.0.113.32');
  assert.equal(limiters.isLoginRateLimited(first), false);
  assert.equal(limiters.isLoginRateLimited(second), false);
  assert.equal(limiters.isLoginRateLimited(third), true);
  assert.equal(limiters.isLoginRateLimited(first), false);
});
