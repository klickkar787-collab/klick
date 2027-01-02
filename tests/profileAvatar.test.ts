import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import type { Pool } from 'pg';

import { createAuthRouter, SESSION_COOKIE_NAME } from '../src/server/authRoutes.ts';
import type { ProfileAvatarStorage, StoredProfileAvatar } from '../src/server/profileAvatarStorage.ts';

const customer = {
  id: 'b23e4567-e89b-42d3-a456-426614174010',
  email: 'avatar@example.test',
  full_name: 'Avatar Customer',
  phone: '+919876543210',
  company_name: null,
  avatar_preset: 'female',
  role: 'customer',
  status: 'active',
  created_at: new Date('2026-12-18T00:00:00.000Z'),
  last_login_at: null,
};

function makePool(user: typeof customer | null = customer, onQuery?: () => void): Pool {
  return {
    query: async (sql: string) => {
      onQuery?.();
      if (sql.includes('FROM user_sessions')) return { rows: user ? [user] : [], rowCount: user ? 1 : 0 };
      if (sql.includes('INSERT INTO rate_limit_counters')) return { rows: [{ hit_count: 1 }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    },
  } as unknown as Pool;
}

async function withAvatarServer(
  run: (baseUrl: string) => Promise<void>,
  pool: Pool,
  storage: ProfileAvatarStorage,
) {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json());
  app.use('/api/auth', createAuthRouter(pool, storage));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start profile avatar test server');
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  }
}

function makeStorage() {
  const saved = new Map<string, StoredProfileAvatar>();
  const storage: ProfileAvatarStorage = {
    put: async (userId, contentType, bytes) => {
      saved.set(userId, { contentType, bytes: Buffer.from(bytes) });
    },
    get: async (userId) => saved.get(userId) || null,
  };
  return { storage, saved };
}

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x01, 0x02]);

test('customer can upload a private JPEG avatar and retrieve it through the authenticated route', async () => {
  const pool = makePool();
  const { storage, saved } = makeStorage();

  await withAvatarServer(async (baseUrl) => {
    const upload = await fetch(`${baseUrl}/api/auth/profile/avatar`, {
      method: 'PUT',
      headers: {
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=customer-session`,
        'Content-Type': 'image/jpeg',
      },
      body: jpeg,
    });
    assert.equal(upload.status, 200);
    assert.deepEqual(await upload.json(), { success: true });
    assert.equal(saved.size, 1);
    assert.deepEqual(saved.get(customer.id)?.bytes, jpeg);
    assert.equal(saved.get(customer.id)?.contentType, 'image/jpeg');

    const read = await fetch(`${baseUrl}/api/auth/profile/avatar`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=customer-session` },
    });
    assert.equal(read.status, 200);
    assert.equal(read.headers.get('content-type'), 'image/jpeg');
    assert.match(read.headers.get('cache-control') || '', /no-store/);
    assert.deepEqual(Buffer.from(await read.arrayBuffer()), jpeg);
  }, pool, storage);
});

test('profile avatar upload rejects an untrusted origin before checking the session', async () => {
  let databaseCalls = 0;
  const pool = makePool(customer, () => { databaseCalls += 1; });
  const { storage, saved } = makeStorage();

  await withAvatarServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/profile/avatar`, {
      method: 'PUT',
      headers: {
        Origin: 'https://attacker.example',
        Cookie: `${SESSION_COOKIE_NAME}=customer-session`,
        'Content-Type': 'image/jpeg',
      },
      body: jpeg,
    });
    assert.equal(response.status, 403);
    assert.equal(databaseCalls, 0);
    assert.equal(saved.size, 0);
  }, pool, storage);
});

test('profile avatar upload rejects unsupported formats and mismatched image signatures', async () => {
  const pool = makePool();
  const { storage, saved } = makeStorage();

  await withAvatarServer(async (baseUrl) => {
    const unsupported = await fetch(`${baseUrl}/api/auth/profile/avatar`, {
      method: 'PUT',
      headers: {
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=customer-session`,
        'Content-Type': 'image/svg+xml',
      },
      body: '<svg></svg>',
    });
    assert.equal(unsupported.status, 415);

    const mismatched = await fetch(`${baseUrl}/api/auth/profile/avatar`, {
      method: 'PUT',
      headers: {
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=customer-session`,
        'Content-Type': 'image/png',
      },
      body: jpeg,
    });
    assert.equal(mismatched.status, 400);
    assert.equal(saved.size, 0);
  }, pool, storage);
});

test('administrator accounts cannot upload a customer/provider profile avatar', async () => {
  const admin = { ...customer, role: 'admin' };
  const pool = makePool(admin);
  const { storage, saved } = makeStorage();

  await withAvatarServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/profile/avatar`, {
      method: 'PUT',
      headers: {
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=admin-session`,
        'Content-Type': 'image/jpeg',
      },
      body: jpeg,
    });
    assert.equal(response.status, 403);
    assert.equal(saved.size, 0);
  }, pool, storage);
});

test('profile avatar read falls back to the selected illustrated avatar when no photo exists', async () => {
  const pool = makePool();
  const { storage } = makeStorage();

  await withAvatarServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/profile/avatar`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=customer-session` },
      redirect: 'manual',
    });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), '/assets/avatars/female.svg');
  }, pool, storage);
});
test('profile avatar storage failures return generic unavailable responses without exposing backend details', async () => {
  const pool = makePool();
  const privateBackendDetail = 'S3 authorization failed for secret-key-value';
  const storage: ProfileAvatarStorage = {
    put: async () => {
      throw new Error(privateBackendDetail);
    },
    get: async () => {
      throw new Error(privateBackendDetail);
    },
  };

  await withAvatarServer(async (baseUrl) => {
    const read = await fetch(`${baseUrl}/api/auth/profile/avatar`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=customer-session` },
    });
    assert.equal(read.status, 503);
    assert.match(read.headers.get('cache-control') || '', /no-store/);
    const readBody = await read.text();
    assert.deepEqual(JSON.parse(readBody), { error: 'Profile photo is temporarily unavailable.' });
    assert.equal(readBody.includes(privateBackendDetail), false);

    const upload = await fetch(`${baseUrl}/api/auth/profile/avatar`, {
      method: 'PUT',
      headers: {
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=customer-session`,
        'Content-Type': 'image/jpeg',
      },
      body: jpeg,
    });
    assert.equal(upload.status, 503);
    assert.match(upload.headers.get('cache-control') || '', /no-store/);
    const uploadBody = await upload.text();
    assert.deepEqual(JSON.parse(uploadBody), {
      error: 'Profile photo upload is temporarily unavailable. Please try again later.',
    });
    assert.equal(uploadBody.includes(privateBackendDetail), false);
  }, pool, storage);
});
