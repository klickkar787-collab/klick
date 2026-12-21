import type { ErrorRequestHandler } from 'express';

const PARSER_ERRORS: Record<string, { status: number; message: string }> = {
  'entity.parse.failed': { status: 400, message: 'Request body contains invalid JSON.' },
  'entity.too.large': { status: 413, message: 'Request body is too large.' },
};

/** Return safe JSON errors for malformed/oversized API JSON without exposing parser internals. */
export const apiBodyParserError: ErrorRequestHandler = (error, req, res, next) => {
  const requestPath = req.originalUrl.split('?')[0] || '';
  if (requestPath !== '/api' && !requestPath.startsWith('/api/')) {
    return next(error);
  }

  const errorType = error && typeof error === 'object' && 'type' in error
    ? String((error as { type?: unknown }).type || '')
    : '';
  const parserError = PARSER_ERRORS[errorType];
  if (!parserError) return next(error);

  return res.status(parserError.status).json({ error: parserError.message });
};
