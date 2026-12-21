import type { RequestHandler } from 'express';

/** Lightweight liveness probe: confirms only that the HTTP process is responsive. */
export function createLivenessHandler(): RequestHandler {
  return (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ status: 'ok' });
  };
}
