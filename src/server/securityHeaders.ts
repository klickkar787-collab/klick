import type { NextFunction, Request, Response } from 'express';

const CSP_REPORT_ONLY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self' https:",
  "script-src 'self' https://sdk.cashfree.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  // Report-only first: inventory any gateway or approved CMS origins before enforcing a narrower list.
  "connect-src 'self' https:",
  "report-uri /api/security/csp-report",
  "frame-src 'self' https:",
].join('; ');

export function applySecurityHeaders(
  response: Pick<Response, 'setHeader'>,
  isSecure: boolean,
): void {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  // Observe CSP compatibility without breaking Cashfree checkout or approved remote CMS images.
  response.setHeader('Content-Security-Policy-Report-Only', CSP_REPORT_ONLY);

  // Only advertise HTTPS transport after the trusted proxy confirms a secure request.
  if (isSecure) {
    response.setHeader('Strict-Transport-Security', 'max-age=15552000');
  }
}

export function noStore(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store');
  next();
}

export function securityHeaders(req: Request, res: Response, next: NextFunction): void {
  applySecurityHeaders(res, req.secure);
  next();
}
