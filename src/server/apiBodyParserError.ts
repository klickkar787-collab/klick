import type { ErrorRequestHandler } from 'express';

const PARSER_ERRORS: Record<string, { status: number; message: string }> = {
  'entity.parse.failed': { status: 400, message: 'Request body contains invalid JSON.' },
  'entity.too.large': { status: 413, message: 'Request body is too large.' },
  'request.aborted': { status: 400, message: 'Request body was interrupted.' },
  'request.size.invalid': { status: 400, message: 'Request body size is invalid.' },
  'charset.unsupported': { status: 415, message: 'Request body charset is not supported.' },
  'encoding.unsupported': { status: 415, message: 'Request body encoding is not supported.' },
  'entity.verify.failed': { status: 403, message: 'Request body could not be verified.' },
};

/** Return safe JSON errors for known API JSON parser failures without exposing parser internals. */
export const apiBodyParserError: ErrorRequestHandler = (error, req, res, next) => {
  const requestPath = req.originalUrl.split('?')[0] || '';
  if (requestPath !== '/api' && !requestPath.startsWith('/api/')) {
    return next(error);
  }

  // Only accept the parser's own string identifier; never coerce inherited or hostile values.
  const errorType = error && typeof error === 'object' && Object.hasOwn(error, 'type')
    && typeof (error as { type?: unknown }).type === 'string'
    ? (error as { type: string }).type
    : '';
  if (!Object.hasOwn(PARSER_ERRORS, errorType)) return next(error);
  const parserError = PARSER_ERRORS[errorType];

  return res.status(parserError.status).json({ error: parserError.message });
};
