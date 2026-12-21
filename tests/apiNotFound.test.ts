import assert from 'node:assert/strict';
import test from 'node:test';
import type { Request, Response } from 'express';
import { apiNotFound } from '../src/server/apiNotFound.ts';

test('unknown API paths return a JSON 404 instead of the SPA document', () => {
  let statusCode = 0;
  let body: unknown;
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

  apiNotFound({} as Request, response as unknown as Response, () => {});
  assert.equal(statusCode, 404);
  assert.deepEqual(body, { error: 'API route not found.' });
});
