import express, { Router, Request, Response } from 'express';
import type { Pool } from 'pg';
import { isSharedRateLimited } from './sharedRateLimit.ts';

type Report = Record<string, unknown>;

function isRecord(value: unknown): value is Report {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function shortText(value: unknown, max: number): string | undefined {
  return typeof value === 'string' && value.trim()
    ? value.trim().slice(0, max)
    : undefined;
}

/** Keep useful CSP diagnostics while dropping full URLs, paths, query strings and source snippets. */
export function sanitizeCspReport(value: unknown): Report[] {
  const reports: Report[] = [];
  if (Array.isArray(value)) {
    for (const item of value) {
      if (isRecord(item)) reports.push(isRecord(item.body) ? item.body : item);
    }
  } else if (isRecord(value)) {
    const legacy = value['csp-report'];
    reports.push(isRecord(legacy) ? legacy : value);
  }

  return reports.slice(0, 10).map((report) => {
    const sanitized: Report = {};
    const directive = shortText(report['effective-directive'] ?? report.effectiveDirective ?? report['violated-directive'], 120);
    const disposition = shortText(report.disposition, 24);
    const statusCode = report['status-code'] ?? report.statusCode;
    const blocked = shortText(report['blocked-uri'] ?? report.blockedURL, 2048);
    if (directive) sanitized.directive = directive;
    if (disposition) sanitized.disposition = disposition;
    if (typeof statusCode === 'number' && Number.isInteger(statusCode) && statusCode >= 0 && statusCode <= 999) {
      sanitized.statusCode = statusCode;
    }
    if (blocked) {
      try {
        const parsed = new URL(blocked);
        sanitized.blockedUri = parsed.origin === 'null' ? parsed.protocol : parsed.origin;
      } catch {
        if (/^(inline|eval|data|blob):?$/i.test(blocked)) sanitized.blockedUri = blocked.slice(0, 16);
      }
    }
    return sanitized;
  }).filter((report) => Object.keys(report).length > 0);
}

export function createCspReportRouter(pool: Pool | null): Router {
  const router = Router();
  router.use((_req: Request, res: Response, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  router.post(
    '/',
    express.json({ type: ['application/csp-report', 'application/reports+json'], limit: '16kb' }),
    async (req: Request, res: Response) => {
      if (await isSharedRateLimited(pool, req, 'security:csp-report', 60_000, 60)) {
        return res.status(429).end();
      }
      const reports = sanitizeCspReport(req.body);
      for (const report of reports) {
        console.warn('CSP violation report:', JSON.stringify(report));
      }
      return res.status(204).end();
    },
  );
  return router;
}
