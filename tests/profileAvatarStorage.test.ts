import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import {
  profileAvatarStorage,
  siteVisitPhotoStorage,
  PROFILE_AVATAR_MAX_BYTES,
  SITE_VISIT_PHOTO_MAX_BYTES,
} from '../src/server/profileAvatarStorage.ts';

const ENV_KEYS = [
  'AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY',
  'AWS_ENDPOINT_URL_S3',
  'AWS_REGION',
  'NEON_STORAGE_BUCKET',
] as const;

const samplePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);

function setStorageEnv() {
  const previous = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
  process.env.AWS_ACCESS_KEY_ID = 'staging-access-key';
  process.env.AWS_SECRET_ACCESS_KEY = 'staging-secret-key-not-real';
  process.env.AWS_ENDPOINT_URL_S3 = 'https://branch-storage.example.test';
  process.env.AWS_REGION = 'ap-southeast-1';
  process.env.NEON_STORAGE_BUCKET = 'klickkar-profile-images';
  return () => {
    for (const key of ENV_KEYS) {
      const value = previous[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}

test('private avatar upload uses a path-style S3 request with a scoped SigV4 signature', async () => {
  const restoreEnv = setStorageEnv();
  const originalFetch = globalThis.fetch;
  let requestUrl = '';
  let requestInit: RequestInit | undefined;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requestUrl = String(input);
    requestInit = init;
    return new Response(null, { status: 200 });
  }) as typeof fetch;

  try {
    const userId = 'b23e4567-e89b-42d3-a456-426614174010';
    await profileAvatarStorage.put(userId, 'image/png', samplePng);

    assert.equal(requestInit?.method, 'PUT');
    assert.equal(
      requestUrl,
      `https://branch-storage.example.test/klickkar-profile-images/profile-avatars/${userId}/profile`,
    );
    const headers = requestInit?.headers as Record<string, string>;
    assert.equal(headers['content-type'], 'image/png');
    assert.equal(headers['x-amz-content-sha256'], createHash('sha256').update(samplePng).digest('hex'));
    assert.match(headers['x-amz-date'], /^\d{8}T\d{6}Z$/);
    assert.match(headers.Authorization, /^AWS4-HMAC-SHA256 Credential=staging-access-key\//);
    assert.match(headers.Authorization, /ap-southeast-1\/s3\/aws4_request/);
    assert.match(headers.Authorization, /Signature=[a-f0-9]{64}$/);
    assert.equal(Buffer.from(requestInit?.body as Uint8Array).compare(samplePng), 0);
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv();
  }
});

test('private avatar read returns only supported image content', async () => {
  const restoreEnv = setStorageEnv();
  const originalFetch = globalThis.fetch;
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);

  globalThis.fetch = (async () =>
    new Response(new Uint8Array(jpeg), {
      status: 200,
      headers: { 'content-type': 'image/jpeg' },
    })) as typeof fetch;

  try {
    const image = await profileAvatarStorage.get('b23e4567-e89b-42d3-a456-426614174010');
    assert.deepEqual(image, { contentType: 'image/jpeg', bytes: jpeg });
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv();
  }
});

test('avatar reads fall back when storage is not configured, while uploads fail closed', async () => {
  const restore = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
  for (const key of ENV_KEYS) delete process.env[key];
  try {
    assert.equal(await profileAvatarStorage.get('b23e4567-e89b-42d3-a456-426614174010'), null);
    await assert.rejects(
      () => profileAvatarStorage.put('b23e4567-e89b-42d3-a456-426614174010', 'image/png', samplePng),
      /not configured/,
    );
    assert.equal(samplePng.length < PROFILE_AVATAR_MAX_BYTES, true);
  } finally {
    for (const key of ENV_KEYS) {
      const value = restore[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});


test('private site visit photo upload uses a scoped booking object path and SigV4 signature', async () => {
  const restoreEnv = setStorageEnv();
  const originalFetch = globalThis.fetch;
  let requestUrl = '';
  let requestInit: RequestInit | undefined;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requestUrl = String(input);
    requestInit = init;
    return new Response(null, { status: 200 });
  }) as typeof fetch;
  try {
    const bookingId = 'c23e4567-e89b-42d3-a456-426614174011';
    const photoId = 'd23e4567-e89b-42d3-a456-426614174012';
    await siteVisitPhotoStorage.put(bookingId, photoId, 'image/png', samplePng);
    assert.equal(requestInit?.method, 'PUT');
    assert.equal(
      requestUrl,
      `https://branch-storage.example.test/klickkar-profile-images/site-visit-photos/${bookingId}/${photoId}`,
    );
    const headers = requestInit?.headers as Record<string, string>;
    assert.equal(headers['content-type'], 'image/png');
    assert.equal(headers['x-amz-content-sha256'], createHash('sha256').update(samplePng).digest('hex'));
    assert.match(headers.Authorization, /^AWS4-HMAC-SHA256 Credential=staging-access-key\//);
    assert.match(headers.Authorization, /Signature=[a-f0-9]{64}$/);
    assert.equal(Buffer.from(requestInit?.body as Uint8Array).compare(samplePng), 0);
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv();
  }
});

test('private site visit photo reads only supported image bytes and deletes the scoped object', async () => {
  const restoreEnv = setStorageEnv();
  const originalFetch = globalThis.fetch;
  const bookingId = 'c23e4567-e89b-42d3-a456-426614174011';
  const photoId = 'd23e4567-e89b-42d3-a456-426614174012';
  const webp = Buffer.from('RIFF0000WEBPdata');
  const requests: Array<{ url: string; method: string }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({ url: String(input), method: String(init?.method || 'GET') });
    return init?.method === 'DELETE'
      ? new Response(null, { status: 204 })
      : new Response(new Uint8Array(webp), { status: 200, headers: { 'content-type': 'image/webp' } });
  }) as typeof fetch;
  try {
    const image = await siteVisitPhotoStorage.get(bookingId, photoId);
    assert.deepEqual(image, { contentType: 'image/webp', bytes: webp });
    await siteVisitPhotoStorage.delete(bookingId, photoId);
    assert.deepEqual(requests.map((item) => item.method), ['GET', 'DELETE']);
    assert.ok(requests.every((item) => item.url.endsWith(`/site-visit-photos/${bookingId}/${photoId}`)));
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv();
  }
});

test('site visit photo storage rejects invalid identifiers, formats, and oversize uploads', async () => {
  const restoreEnv = setStorageEnv();
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = (async () => {
    requests += 1;
    return new Response(null, { status: 200 });
  }) as typeof fetch;
  try {
    const bookingId = 'c23e4567-e89b-42d3-a456-426614174011';
    const photoId = 'd23e4567-e89b-42d3-a456-426614174012';
    await assert.rejects(
      () => siteVisitPhotoStorage.put(bookingId, photoId, 'image/svg+xml', samplePng),
      /JPG, PNG, or WebP/,
    );
    await assert.rejects(
      () => siteVisitPhotoStorage.put(bookingId, photoId, 'image/png', Buffer.alloc(SITE_VISIT_PHOTO_MAX_BYTES + 1)),
      /5 MB/,
    );
    await assert.rejects(
      () => siteVisitPhotoStorage.get('not-a-booking-id', photoId),
      /identifier is invalid/,
    );
    assert.equal(requests, 0);
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv();
  }
});
test('private avatar read cancels an oversized response from its declared content length', async () => {
  const restoreEnv = setStorageEnv();
  const originalFetch = globalThis.fetch;
  let cancelled = false;
  let pulls = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulls += 1;
      controller.enqueue(new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
    },
    cancel() {
      cancelled = true;
    },
  }, { highWaterMark: 0 });
  globalThis.fetch = (async () => new Response(body, {
    status: 200,
    headers: {
      'content-type': 'image/png',
      'content-length': String(PROFILE_AVATAR_MAX_BYTES + 1),
    },
  })) as typeof fetch;

  try {
    const image = await profileAvatarStorage.get('b23e4567-e89b-42d3-a456-426614174010');
    assert.equal(image, null);
    assert.equal(cancelled, true, 'the oversized response stream must be cancelled');
    assert.equal(pulls, 0, 'the response body must not be read when Content-Length exceeds the limit');
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv();
  }
});

test('private site visit photo read cancels a chunked body as soon as it exceeds the byte limit', async () => {
  const restoreEnv = setStorageEnv();
  const originalFetch = globalThis.fetch;
  const bookingId = 'c23e4567-e89b-42d3-a456-426614174011';
  const photoId = 'd23e4567-e89b-42d3-a456-426614174012';
  let cancelled = false;
  let chunksSent = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      chunksSent += 1;
      controller.enqueue(new Uint8Array(2 * 1024 * 1024));
    },
    cancel() {
      cancelled = true;
    },
  }, { highWaterMark: 0 });
  globalThis.fetch = (async () => new Response(body, {
    status: 200,
    headers: { 'content-type': 'image/webp' },
  })) as typeof fetch;

  try {
    const image = await siteVisitPhotoStorage.get(bookingId, photoId);
    assert.equal(image, null);
    assert.equal(chunksSent, 3, 'the reader must stop on the first chunk that crosses the configured limit');
    assert.equal(cancelled, true, 'the chunked response must be cancelled once oversized');
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv();
  }
});
