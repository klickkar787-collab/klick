import assert from 'node:assert/strict';
import test from 'node:test';
import type { Request, Response } from 'express';
import { createLivenessHandler } from '../src/server/liveness.ts';

test('liveness returns a generic success response without cacheable headers', () => {
  let statusCode = 0;
  let body: unknown;
  const headers: Record<string, string> = {};
  const response = {
    setHeader(name: string, value: string) {
      headers[name] = value;
      return this;
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(value: unknown) {
      body = value;
      return this;
    },
  };

  createLivenessHandler()({} as Request, response as unknown as Response, () => {});
  assert.equal(statusCode, 200);
  assert.deepEqual(body, { status: 'ok' });
  assert.deepEqual(headers, { 'Cache-Control': 'no-store' });
});
