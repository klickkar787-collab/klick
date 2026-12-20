import assert from 'node:assert/strict';
import test from 'node:test';
import type { Request, Response } from 'express';
import { createReadinessHandler } from '../src/server/readiness.ts';

async function invoke(checkDatabase: () => Promise<boolean>) {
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

  const handler = createReadinessHandler(checkDatabase);
  await handler({} as Request, response as unknown as Response, () => {});
  return { statusCode, body };
}

test('readiness returns ready only when the database check succeeds', async () => {
  assert.deepEqual(await invoke(async () => true), {
    statusCode: 200,
    body: { status: 'ready' },
  });
});

test('readiness returns a generic unavailable response when the database is not configured', async () => {
  assert.deepEqual(await invoke(async () => false), {
    statusCode: 503,
    body: { status: 'not_ready' },
  });
});

test('readiness hides database errors and never returns connection details', async () => {
  const result = await invoke(async () => {
    throw new Error('sensitive connection detail');
  });
  assert.deepEqual(result, {
    statusCode: 503,
    body: { status: 'not_ready' },
  });
  assert.doesNotMatch(JSON.stringify(result.body), /sensitive connection detail/);
});
