import assert from 'node:assert/strict';
import test from 'node:test';
import type { NextFunction, Request, Response } from 'express';
import { apiBodyParserError } from '../src/server/apiBodyParserError.ts';

function invoke(error: unknown, originalUrl: string) {
  let statusCode = 0;
  let body: unknown;
  let forwarded: unknown;
  const response = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(value: unknown) {
      body = value;
      return this;
    },
  };

  apiBodyParserError(
    error,
    { originalUrl } as Request,
    response as unknown as Response,
    ((nextError?: unknown) => { forwarded = nextError; }) as NextFunction,
  );
  return { statusCode, body, forwarded };
}

test('malformed API JSON returns a generic JSON 400 without parser details', () => {
  const result = invoke({ type: 'entity.parse.failed', message: 'Unexpected token at byte 12' }, '/api/auth/login');
  assert.equal(result.statusCode, 400);
  assert.deepEqual(result.body, { error: 'Request body contains invalid JSON.' });
  assert.equal(result.forwarded, undefined);
  assert.doesNotMatch(JSON.stringify(result.body), /byte 12|Unexpected token/);
});

test('oversized API JSON returns a generic JSON 413', () => {
  const result = invoke({ type: 'entity.too.large', message: 'body exceeded limit' }, '/api/chat?source=web');
  assert.equal(result.statusCode, 413);
  assert.deepEqual(result.body, { error: 'Request body is too large.' });
  assert.equal(result.forwarded, undefined);
});

test('non-API parser errors are passed to the next error handler', () => {
  const error = { type: 'entity.parse.failed' };
  const result = invoke(error, '/contact');
  assert.equal(result.statusCode, 0);
  assert.equal(result.body, undefined);
  assert.equal(result.forwarded, error);
});

test('unknown API errors are passed to the next error handler', () => {
  const error = new Error('unexpected failure');
  const result = invoke(error, '/api/auth/login');
  assert.equal(result.statusCode, 0);
  assert.equal(result.body, undefined);
  assert.equal(result.forwarded, error);
});
