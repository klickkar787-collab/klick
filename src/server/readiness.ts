import type { RequestHandler } from 'express';

type DatabaseCheck = () => Promise<boolean>;

/**
 * Creates a readiness handler that reports only whether the app can reach its database.
 * It intentionally hides connection details and keeps liveness checks independent.
 */
export function createReadinessHandler(checkDatabase: DatabaseCheck): RequestHandler {
  return async (_req, res) => {
    try {
      const ready = await checkDatabase();
      return res.status(ready ? 200 : 503).json({
        status: ready ? 'ready' : 'not_ready',
      });
    } catch {
      return res.status(503).json({ status: 'not_ready' });
    }
  };
}
