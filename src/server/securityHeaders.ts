import type { NextFunction, Request, Response } from 'express';

export function applySecurityHeaders(
  response: Pick<Response, 'setHeader'>,
  isSecure: boolean,
): void {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  // Only advertise HTTPS transport after the trusted proxy confirms a secure request.
  if (isSecure) {
    response.setHeader('Strict-Transport-Security', 'max-age=15552000');
  }
}

export function securityHeaders(req: Request, res: Response, next: NextFunction): void {
  applySecurityHeaders(res, req.secure);
  next();
}
