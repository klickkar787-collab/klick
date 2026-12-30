import assert from 'node:assert/strict';
import test from 'node:test';
import type { Request, Response } from 'express';
import { createReadinessHandler } from '../src/server/readiness.ts';

async function invoke(handler: ReturnType<typeof createReadinessHandler>) {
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

  await handler({} as Request, response as unknown as Response, () => {});
  return { statusCode, body, headers };
}

test('readiness returns ready only when the database check succeeds', async () => {
  const result = await invoke(createReadinessHandler(async () => true));
  assert.deepEqual(result, {
    statusCode: 200,
    body: { status: 'ready' },
    headers: { 'Cache-Control': 'no-store' },
  });
});

test('readiness returns a generic unavailable response when the database is not configured', async () => {
  const result = await invoke(createReadinessHandler(async () => false));
  assert.deepEqual(result, {
    statusCode: 503,
    body: { status: 'not_ready' },
    headers: { 'Cache-Control': 'no-store' },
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
    headers: { 'Cache-Control': 'no-store' },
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


test('readiness caches results for five seconds and refreshes at the TTL boundary', async () => {
  const originalNow = Date.now;
  let now = 100_000;
  let calls = 0;
  Date.now = () => now;
  try {
    const handler = createReadinessHandler(async () => {
      calls += 1;
      return true;
    });

    const first = await invoke(handler);
    now += 4_999;
    const cached = await invoke(handler);
    assert.equal(first.statusCode, 200);
    assert.equal(cached.statusCode, 200);
    assert.equal(calls, 1, 'a probe within the cache window reuses the result');

    now += 1;
    const refreshed = await invoke(handler);
    assert.equal(refreshed.statusCode, 200);
    assert.equal(calls, 2, 'a probe at the TTL boundary refreshes the database check');
  } finally {
    Date.now = originalNow;
  }
});

test('readiness caches a failed database probe briefly, then retries after the TTL', async () => {
  const originalNow = Date.now;
  let now = 200_000;
  let calls = 0;
  Date.now = () => now;
  try {
    const handler = createReadinessHandler(async () => {
      calls += 1;
      return calls > 1;
    });

    const first = await invoke(handler);
    now += 4_999;
    const cachedFailure = await invoke(handler);
    assert.equal(first.statusCode, 503);
    assert.equal(cachedFailure.statusCode, 503);
    assert.equal(calls, 1, 'a failed probe is cached to avoid repeatedly hitting an unavailable database');

    now += 1;
    const recovered = await invoke(handler);
    assert.equal(recovered.statusCode, 200);
    assert.equal(calls, 2, 'the database is checked again at the TTL boundary');
  } finally {
    Date.now = originalNow;
  }
});

test('readiness performs its first database check when the clock starts at zero', async () => {
  const originalNow = Date.now;
  let calls = 0;
  Date.now = () => 0;
  try {
    const handler = createReadinessHandler(async () => {
      calls += 1;
      return true;
    });

    const first = await invoke(handler);
    const cached = await invoke(handler);
    assert.equal(first.statusCode, 200);
    assert.equal(cached.statusCode, 200);
    assert.equal(calls, 1, 'the first probe must not mistake the uninitialized cache for a cached failure');
  } finally {
    Date.now = originalNow;
  }
});
