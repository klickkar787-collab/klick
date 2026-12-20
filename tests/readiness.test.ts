import assert from 'node:assert/strict';
import test from 'node:test';
import type { Request, Response } from 'express';
import { createReadinessHandler } from '../src/server/readiness.ts';

async function invoke(handler: ReturnType<typeof createReadinessHandler>) {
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

  await handler({} as Request, response as unknown as Response, () => {});
  return { statusCode, body };
}

test('readiness returns ready only when the database check succeeds', async () => {
  const result = await invoke(createReadinessHandler(async () => true));
  assert.deepEqual(result, {
    statusCode: 200,
    body: { status: 'ready' },
  });
});

test('readiness returns a generic unavailable response when the database is not configured', async () => {
  const result = await invoke(createReadinessHandler(async () => false));
  assert.deepEqual(result, {
    statusCode: 503,
    body: { status: 'not_ready' },
  });
});

test('readiness hides database errors and never returns connection details', async () => {
  const handler = createReadinessHandler(async () => {
    throw new Error('sensitive connection detail');
  });
  const result = await invoke(handler);
  assert.deepEqual(result, {
    statusCode: 503,
    body: { status: 'not_ready' },
  });
  assert.doesNotMatch(JSON.stringify(result.body), /sensitive connection detail/);
});

test('concurrent readiness probes share a single database check', async () => {
  let calls = 0;
  const handler = createReadinessHandler(async () => {
    calls += 1;
    await new Promise((resolve) => setTimeout(resolve, 10));
    return true;
  });

  const [first, second] = await Promise.all([invoke(handler), invoke(handler)]);
  assert.equal(calls, 1);
  assert.equal(first.statusCode, 200);
  assert.equal(second.statusCode, 200);
});
