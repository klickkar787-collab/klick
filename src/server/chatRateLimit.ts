import type { Request } from 'express';

const CHAT_RATE_WINDOW_MS = 10 * 60 * 1000;
const CHAT_RATE_MAX_ATTEMPTS = 30;
const MAX_CHAT_RATE_ENTRIES = 10_000;

type ChatRateLimitRequest = Pick<Request, 'ip' | 'socket'>;

export function createChatRateLimiter(nowProvider: () => number = Date.now) {
  const chatAttempts = new Map<string, { count: number; resetAt: number }>();

  return (req: ChatRateLimitRequest): boolean => {
    const now = nowProvider();
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const current = chatAttempts.get(key);
    if (!current || current.resetAt <= now) {
      if (chatAttempts.size >= MAX_CHAT_RATE_ENTRIES) {
        for (const [entryKey, entry] of chatAttempts) {
          if (entry.resetAt <= now) chatAttempts.delete(entryKey);
        }
        if (chatAttempts.size >= MAX_CHAT_RATE_ENTRIES) {
          const oldestKey = chatAttempts.keys().next().value;
          if (oldestKey) chatAttempts.delete(oldestKey);
        }
      }
      chatAttempts.set(key, { count: 1, resetAt: now + CHAT_RATE_WINDOW_MS });
      return false;
    }
    current.count += 1;
    return current.count > CHAT_RATE_MAX_ATTEMPTS;
  };
}

const defaultChatRateLimiter = createChatRateLimiter();

export function isChatRateLimited(req: ChatRateLimitRequest): boolean {
  return defaultChatRateLimiter(req);
}
