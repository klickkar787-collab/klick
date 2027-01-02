import type { RequestHandler } from 'express';

type DatabaseCheck = () => Promise<boolean>;
const CACHE_TTL_MS = 5_000;

/**
 * Creates a readiness handler that reports only whether the app can reach its database.
 * Results are briefly cached and concurrent probes share one check to avoid amplifying
 * database traffic when the public endpoint is polled frequently.
 */
export function createReadinessHandler(checkDatabase: DatabaseCheck): RequestHandler {
  let cachedAt: number | null = null;
  let cachedResult = false;
  let inFlight: Promise<boolean> | null = null;

  async function isReady(): Promise<boolean> {
    if (cachedAt !== null && Date.now() - cachedAt < CACHE_TTL_MS) return cachedResult;

    if (!inFlight) {
      inFlight = checkDatabase()
        .then((ready) => {
          cachedResult = ready;
          cachedAt = Date.now();
          return ready;
        })
        .catch(() => {
          cachedResult = false;
          cachedAt = Date.now();
          return false;
        })
        .finally(() => {
          inFlight = null;
        });
    }

    return inFlight;
  }

  return async (_req, res) => {
    // Readiness can change independently of the internal probe cache; intermediaries must not cache this response.
    res.setHeader('Cache-Control', 'no-store');
    const ready = await isReady();
    return res.status(ready ? 200 : 503).json({
      status: ready ? 'ready' : 'not_ready',
    });
  };
}
