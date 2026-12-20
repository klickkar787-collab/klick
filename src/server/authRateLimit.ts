import type { Request } from 'express';

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;
const MAX_LOGIN_ATTEMPT_ENTRIES = 10_000;
const REGISTRATION_WINDOW_MS = 60 * 60 * 1000;
const REGISTRATION_MAX_ATTEMPTS = 5;
const MAX_REGISTRATION_ATTEMPT_ENTRIES = 10_000;

type AuthRateLimitRequest = Pick<Request, 'ip' | 'socket'>;
type Attempt = { count: number; resetAt: number };

function requestKey(req: AuthRateLimitRequest): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function createLimiter(
  windowMs: number,
  maxAttempts: number,
  maxEntries: number,
  nowProvider: () => number,
) {
  const attempts = new Map<string, Attempt>();

  const isLimited = (req: AuthRateLimitRequest): boolean => {
    const now = nowProvider();
    const key = requestKey(req);
    const current = attempts.get(key);
    if (!current || current.resetAt <= now) {
      if (attempts.size >= maxEntries) {
        for (const [entryKey, entry] of attempts) {
          if (entry.resetAt <= now) attempts.delete(entryKey);
        }
        if (attempts.size >= maxEntries) {
          const oldestKey = attempts.keys().next().value;
          if (oldestKey) attempts.delete(oldestKey);
        }
      }
      attempts.set(key, { count: 1, resetAt: now + windowMs });
      return false;
    }
    current.count += 1;
    return current.count > maxAttempts;
  };

  return { isLimited, clear: (req: AuthRateLimitRequest) => attempts.delete(requestKey(req)) };
}

export function createAuthRateLimiters(nowProvider: () => number = Date.now) {
  const login = createLimiter(LOGIN_WINDOW_MS, LOGIN_MAX_ATTEMPTS, MAX_LOGIN_ATTEMPT_ENTRIES, nowProvider);
  const registration = createLimiter(
    REGISTRATION_WINDOW_MS,
    REGISTRATION_MAX_ATTEMPTS,
    MAX_REGISTRATION_ATTEMPT_ENTRIES,
    nowProvider,
  );

  return {
    isLoginRateLimited: login.isLimited,
    clearLoginRateLimit: login.clear,
    isRegistrationRateLimited: registration.isLimited,
  };
}

const defaultLimiters = createAuthRateLimiters();

export const isLoginRateLimited = defaultLimiters.isLoginRateLimited;
export const clearLoginRateLimit = defaultLimiters.clearLoginRateLimit;
export const isRegistrationRateLimited = defaultLimiters.isRegistrationRateLimited;
