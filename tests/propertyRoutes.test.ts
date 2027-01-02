import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import type { Pool } from 'pg';

import { createPropertyRouter } from '../src/server/propertyRoutes.ts';
import { SESSION_COOKIE_NAME } from '../src/server/authRoutes.ts';

const propertyInput = {
  title: 'Test Industrial Plot',
  category: 'Industrial Property',
  location: 'Noida',
  plotArea: '1000 sq yd',
  builtUpArea: '',
  askingPrice: null,
  availability: 'Available for Sale',
  imageUrl: '',
  additionalImages: [],
  description: 'Test listing',
  features: ['Road access'],
  isSample: false,
  isPublished: false,
};

function createAdminPool(failExportAudit = false) {
  let connectCalls = 0;
  const propertyRow = {
    id: '123e4567-e89b-42d3-a456-426614174000',
    title: propertyInput.title,
    category: propertyInput.category,
    location: propertyInput.location,
    plot_area: propertyInput.plotArea,
    built_up_area: propertyInput.builtUpArea,
    asking_price: null,
    availability: propertyInput.availability,
    image_url: '',
    additional_images: [],
    description: propertyInput.description,
    features: propertyInput.features,
    is_sample: false,
    is_published: false,
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    updated_at: new Date('2026-12-18T00:00:00.000Z'),
  };
  const client = {
    query: async (sql: string) => {
      if (sql.includes('INSERT INTO property_listings')) return { rows: [propertyRow], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => {
      if (failExportAudit && sql.includes("action, entity_type, metadata") && sql.includes("lead.exported")) {
        throw new Error('Simulated export audit write failure');
      }
      return ({
      rows: [{
        id: '123e4567-e89b-42d3-a456-426614174001',
        email: 'admin@example.test',
        full_name: 'Test Admin',
        phone: null,
        company_name: null,
        role: 'admin',
        status: 'active',
        password_hash: 'not-used',
        created_at: new Date('2026-12-18T00:00:00.000Z'),
        last_login_at: null,
      }],
    });
    },
    connect: async () => {
      connectCalls += 1;
      return client;
    },
  } as unknown as Pool;
  return { pool, getConnectCalls: () => connectCalls };
}

async function withPropertyServer(run: (baseUrl: string, poolState: ReturnType<typeof createAdminPool>) => Promise<void>, failExportAudit = false) {
  const poolState = createAdminPool(failExportAudit);
  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(poolState.pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start property test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await run(baseUrl, poolState);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test('property create, update and delete reject unauthenticated requests before opening a transaction', async () => {
  let connectCalls = 0;
  const pool = {
    query: async () => ({ rows: [], rowCount: 0 }),
    connect: async () => {
      connectCalls += 1;
      throw new Error('Unauthenticated property mutation must not open a transaction');
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start property test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const propertyId = '123e4567-e89b-42d3-a456-426614174000';
  try {
    const create = await fetch(`${baseUrl}/api/properties`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ property: propertyInput }),
    });
    assert.equal(create.status, 401);
    assert.match(create.headers.get('cache-control') || '', /no-store/);

    const update = await fetch(`${baseUrl}/api/properties/${propertyId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ property: propertyInput }),
    });
    assert.equal(update.status, 401);
    assert.match(update.headers.get('cache-control') || '', /no-store/);

    const remove = await fetch(`${baseUrl}/api/properties/${propertyId}`, {
      method: 'DELETE',
      headers: { Origin: baseUrl },
    });
    assert.equal(remove.status, 401);
    assert.match(remove.headers.get('cache-control') || '', /no-store/);
    assert.equal(connectCalls, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('admin property inventory response is not cacheable', async () => {
  await withPropertyServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/properties/admin`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session` },
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control') || '', /no-store/);
  });
});

test('property create rejects non-boolean publication flags before database writes', async () => {
  await withPropertyServer(async (baseUrl, poolState) => {
    const headers = {
      'Content-Type': 'application/json',
      Origin: baseUrl,
      Cookie: `${SESSION_COOKIE_NAME}=test-session`,
    };
    const invalidProperties = [
      { ...propertyInput, isSample: 'true' },
      { ...propertyInput, isSample: 1 },
      { ...propertyInput, isSample: null },
      { ...propertyInput, isPublished: 'true' },
      { ...propertyInput, isPublished: 1 },
      { ...propertyInput, isPublished: null },
    ];

    const propertyId = '123e4567-e89b-42d3-a456-426614174000';
    for (const property of invalidProperties) {
      const createResponse = await fetch(`${baseUrl}/api/properties`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ property }),
      });
      assert.equal(createResponse.status, 400);

      const updateResponse = await fetch(`${baseUrl}/api/properties/${propertyId}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ property }),
      });
      assert.equal(updateResponse.status, 400);
    }
    assert.equal(poolState.getConnectCalls(), 0, 'malformed publication flags must be rejected before database writes');
  });
});

test('admin can create a property without a route ID', async () => {
  await withPropertyServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/properties`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify({ property: propertyInput }),
    });
    assert.equal(response.status, 201);
    assert.match(response.headers.get('cache-control') || '', /no-store/);
    const body = await response.json() as { property?: { id?: string } };
    assert.equal(body.property?.id, '123e4567-e89b-42d3-a456-426614174000');
  });
});

test('admin property update rejects an invalid UUID before database writes', async () => {
  await withPropertyServer(async (baseUrl, poolState) => {
    const response = await fetch(`${baseUrl}/api/properties/not-a-uuid`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify({ property: propertyInput }),
    });
    assert.equal(response.status, 400);
    assert.match(response.headers.get('cache-control') || '', /no-store/);
    assert.equal(poolState.getConnectCalls(), 0);
  });
});

test('admin property delete rejects an invalid UUID before database writes', async () => {
  await withPropertyServer(async (baseUrl, poolState) => {
    const response = await fetch(`${baseUrl}/api/properties/not-a-uuid`, {
      method: 'DELETE',
      headers: {
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
    });
    assert.equal(response.status, 400);
    assert.match(response.headers.get('cache-control') || '', /no-store/);
    assert.equal(poolState.getConnectCalls(), 0);
  });
});

test('admin property create rejects a mismatched Origin before database writes', async () => {
  await withPropertyServer(async (baseUrl, poolState) => {
    const response = await fetch(`${baseUrl}/api/properties`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://attacker.example',
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify({ property: propertyInput }),
    });
    assert.equal(response.status, 403);
    assert.equal(poolState.getConnectCalls(), 0);
  });
});


test('property mutations reject missing or non-canonical Origin values before database writes', async () => {
  await withPropertyServer(async (baseUrl, poolState) => {
    const headers = {
      'Content-Type': 'application/json',
      Cookie: `${SESSION_COOKIE_NAME}=test-session`,
    };
    const invalidOrigins = [
      undefined,
      `${baseUrl}/unexpected-path`,
      `${baseUrl}?unexpected=query`,
      `https://user:password@${new URL(baseUrl).host}`,
    ];
    const propertyId = '123e4567-e89b-42d3-a456-426614174000';
    const mutations = [
      { method: 'POST', path: '/api/properties', body: JSON.stringify({ property: propertyInput }) },
      { method: 'PUT', path: `/api/properties/${propertyId}`, body: JSON.stringify({ property: propertyInput }) },
      { method: 'DELETE', path: `/api/properties/${propertyId}` },
    ];

    for (const mutation of mutations) {
      for (const origin of invalidOrigins) {
        const requestHeaders = origin === undefined ? headers : { ...headers, Origin: origin };
        const response = await fetch(`${baseUrl}${mutation.path}`, {
          method: mutation.method,
          headers: requestHeaders,
          ...(mutation.body ? { body: mutation.body } : {}),
        });
        assert.equal(response.status, 403, `Expected ${mutation.method} to reject Origin ${origin ?? '(missing)'}`);
        assert.match(response.headers.get('cache-control') || '', /no-store/);
      }
    }
    assert.equal(poolState.getConnectCalls(), 0);
  });
});

test('property create rejects non-object property payloads before opening a database transaction', async () => {
  await withPropertyServer(async (baseUrl, poolState) => {
    const headers = { 'Content-Type': 'application/json', Origin: baseUrl, Cookie: `${SESSION_COOKIE_NAME}=test-session` };
    for (const property of [[], null, 'not-an-object']) {
      const response = await fetch(`${baseUrl}/api/properties`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ property }),
      });
      assert.equal(response.status, 400);
      assert.match(response.headers.get('cache-control') || '', /no-store/);
    }
    assert.equal(poolState.getConnectCalls(), 0);
  });
});

test('property update rejects non-object property payloads before opening a database transaction', async () => {
  await withPropertyServer(async (baseUrl, poolState) => {
    const headers = { 'Content-Type': 'application/json', Origin: baseUrl, Cookie: `${SESSION_COOKIE_NAME}=test-session` };
    const propertyId = '123e4567-e89b-42d3-a456-426614174000';
    for (const property of [[], null, 'not-an-object']) {
      const response = await fetch(`${baseUrl}/api/properties/${propertyId}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ property }),
      });
      assert.equal(response.status, 400);
      assert.match(response.headers.get('cache-control') || '', /no-store/);
    }
    assert.equal(poolState.getConnectCalls(), 0);
  });
});

test('property create rejects oversized or malformed image and feature arrays', async () => {
  await withPropertyServer(async (baseUrl, poolState) => {
    const headers = { 'Content-Type': 'application/json', Origin: baseUrl, Cookie: `${SESSION_COOKIE_NAME}=test-session` };
    const tooManyImages = await fetch(`${baseUrl}/api/properties`, { method: 'POST', headers, body: JSON.stringify({ property: { ...propertyInput, additionalImages: Array(11).fill('https://example.com/image.jpg') } }) });
    assert.equal(tooManyImages.status, 400);
    const tooManyFeatures = await fetch(`${baseUrl}/api/properties`, { method: 'POST', headers, body: JSON.stringify({ property: { ...propertyInput, features: Array(31).fill('Feature') } }) });
    assert.equal(tooManyFeatures.status, 400);
    const malformedFeatures = await fetch(`${baseUrl}/api/properties`, { method: 'POST', headers, body: JSON.stringify({ property: { ...propertyInput, features: 'not-an-array' } }) });
    assert.equal(malformedFeatures.status, 400);
    assert.equal(poolState.getConnectCalls(), 0);
  });
});

test('property create rejects malformed, blank and oversized image or feature entries', async () => {
  await withPropertyServer(async (baseUrl, poolState) => {
    const headers = { 'Content-Type': 'application/json', Origin: baseUrl, Cookie: `${SESSION_COOKIE_NAME}=test-session` };
    const invalidCases = [
      { ...propertyInput, additionalImages: [42] },
      { ...propertyInput, additionalImages: [''] },
      { ...propertyInput, additionalImages: ['https://example.com/' + 'x'.repeat(2050)] },
      { ...propertyInput, imageUrl: 42 },
      { ...propertyInput, imageUrl: 'https://example.com/' + 'x'.repeat(2050) },
      { ...propertyInput, imageUrl: ' https://example.com/property.jpg' },
      { ...propertyInput, imageUrl: 'https://example.com/property.jpg ' },
      { ...propertyInput, additionalImages: [' https://example.com/gallery.jpg'] },
      { ...propertyInput, additionalImages: ['https://example.com/gallery.jpg '] },
      { ...propertyInput, features: ['   '] },
      { ...propertyInput, features: ['x'.repeat(241)] },
    ];
    for (const property of invalidCases) {
      const response = await fetch(`${baseUrl}/api/properties`, {
        method: 'POST', headers, body: JSON.stringify({ property }),
      });
      assert.equal(response.status, 400);
    }
    assert.equal(poolState.getConnectCalls(), 0);
  });
});

test('property create and update reject overlong text fields instead of silently truncating them', async () => {
  await withPropertyServer(async (baseUrl, poolState) => {
    const headers = { 'Content-Type': 'application/json', Origin: baseUrl, Cookie: `${SESSION_COOKIE_NAME}=test-session` };
    const propertyId = '123e4567-e89b-42d3-a456-426614174000';
    const invalidProperties = [
      { ...propertyInput, title: 'x'.repeat(181) },
      { ...propertyInput, category: 'x'.repeat(61) },
      { ...propertyInput, location: 'x'.repeat(241) },
      { ...propertyInput, availability: 'x'.repeat(41) },
      { ...propertyInput, plotArea: 'x'.repeat(121) },
      { ...propertyInput, builtUpArea: 'x'.repeat(121) },
      { ...propertyInput, description: 'x'.repeat(12001) },
      { ...propertyInput, plotArea: 1200 },
    ];

    for (const property of invalidProperties) {
      const createResponse = await fetch(`${baseUrl}/api/properties`, {
        method: 'POST', headers, body: JSON.stringify({ property }),
      });
      assert.equal(createResponse.status, 400);

      const updateResponse = await fetch(`${baseUrl}/api/properties/${propertyId}`, {
        method: 'PUT', headers, body: JSON.stringify({ property }),
      });
      assert.equal(updateResponse.status, 400);
    }
    assert.equal(poolState.getConnectCalls(), 0, 'invalid text must be rejected before opening a database connection');
  });
});

test('property create accepts decimal prices but rejects non-decimal numeric string formats', async () => {
  await withPropertyServer(async (baseUrl, poolState) => {
    const headers = { 'Content-Type': 'application/json', Origin: baseUrl, Cookie: `${SESSION_COOKIE_NAME}=test-session` };
    const decimalPrice = await fetch(`${baseUrl}/api/properties`, {
      method: 'POST', headers, body: JSON.stringify({ property: { ...propertyInput, askingPrice: '125000.75' } }),
    });
    assert.equal(decimalPrice.status, 201);
    const numericDecimalPrice = await fetch(`${baseUrl}/api/properties`, {
      method: 'POST', headers, body: JSON.stringify({ property: { ...propertyInput, askingPrice: 125000.75 } }),
    });
    assert.equal(numericDecimalPrice.status, 201);
    assert.equal(poolState.getConnectCalls(), 2);
    for (const askingPrice of ['0x10', '1e6', '+100', '1,000', '-100', '125000.755', 125000.755]) {
      const response = await fetch(`${baseUrl}/api/properties`, {
        method: 'POST', headers, body: JSON.stringify({ property: { ...propertyInput, askingPrice } }),
      });
      assert.equal(response.status, 400, `Expected ${askingPrice} to be rejected`);
    }
    assert.equal(poolState.getConnectCalls(), 2, 'invalid price formats must be rejected before opening another database connection');
  });
});

test('property update rejects prices with more than two decimal places before database writes', async () => {
  await withPropertyServer(async (baseUrl, poolState) => {
    const response = await fetch(`${baseUrl}/api/properties/123e4567-e89b-42d3-a456-426614174000`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify({ property: { ...propertyInput, askingPrice: 125000.755 } }),
    });
    assert.equal(response.status, 400);
    assert.equal(poolState.getConnectCalls(), 0);
  });
});

test('property create rejects non-numeric prices and credential-bearing image URLs', async () => {
  await withPropertyServer(async (baseUrl, poolState) => {
    const invalidPrice = await fetch(`${baseUrl}/api/properties`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify({ property: { ...propertyInput, askingPrice: true } }),
    });
    assert.equal(invalidPrice.status, 400);

    const credentialImage = await fetch(`${baseUrl}/api/properties`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify({
        property: { ...propertyInput, imageUrl: 'https://user:password@example.com/property.jpg' },
      }),
    });
    assert.equal(credentialImage.status, 400);
    assert.equal(poolState.getConnectCalls(), 0);
  });
});


test('AI lead capture serializes duplicate phone checks inside its transaction', async () => {
  const statements: string[] = [];
  const phone = '9876543210';
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      statements.push(sql);
      if (sql.includes('INSERT INTO leads')) return { rows: [{ id: '323e4567-e89b-42d3-a456-426614174002' }], rowCount: 1 };
      if (sql.includes('SELECT id FROM leads')) return { rows: [], rowCount: 0 };
      if (sql.includes('pg_advisory_xact_lock')) assert.equal(values?.[0], phone);
      return { rows: [], rowCount: 1 };
    },
    release: () => undefined,
  };
  const pool = {
    connect: async () => client,
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start property test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const response = await fetch(`${baseUrl}/api/properties/ai-leads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({
        lead: { name: 'Test Buyer', phone, serviceRequired: 'Industrial property', location: 'Noida', message: 'Interested' },
      }),
    });
    assert.equal(response.status, 201);
    const lockIndex = statements.findIndex((sql) => sql.includes('pg_advisory_xact_lock'));
    const duplicateCheckIndex = statements.findIndex((sql) => sql.includes('SELECT id FROM leads'));
    assert.ok(lockIndex >= 0);
    assert.ok(duplicateCheckIndex > lockIndex);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});



test('AI lead capture rejects incomplete customer details before opening a database transaction', async () => {
  let connectCalls = 0;
  const pool = {
    connect: async () => {
      connectCalls += 1;
      throw new Error('Database should not be reached for invalid lead details');
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start property test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const invalidLeads = [
      { phone: '9876543210', serviceRequired: 'Industrial property', location: 'Noida' },
      { name: 'Test Buyer', phone: '12345', serviceRequired: 'Industrial property', location: 'Noida' },
      { name: 'Test Buyer', phone: '9876543210', location: 'Noida' },
      { name: 'Test Buyer', phone: '9876543210', serviceRequired: 'Industrial property' },
    ];
    for (const lead of invalidLeads) {
      const response = await fetch(`${baseUrl}/api/properties/ai-leads`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: baseUrl },
        body: JSON.stringify({ lead }),
      });
      assert.equal(response.status, 400);
    }
    assert.equal(connectCalls, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('admin property enquiry pagination uses a stable tuple cursor and returns hasMore metadata', async () => {
  const enquiryQueryCalls: Array<{ sql: string; values?: unknown[] }> = [];
  const adminUser = {
    id: '123e4567-e89b-42d3-a456-426614174099',
    email: 'admin@example.test',
    full_name: 'Test Admin',
    phone: null,
    company_name: null,
    role: 'admin',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const rows = [
    { id: '123e4567-e89b-42d3-a456-426614174003', created_at: new Date('2026-12-18T03:00:00.000Z'), chat_history: [] },
    { id: '123e4567-e89b-42d3-a456-426614174002', created_at: new Date('2026-12-18T02:00:00.000Z'), chat_history: [] },
    { id: '123e4567-e89b-42d3-a456-426614174001', created_at: new Date('2026-12-18T01:00:00.000Z'), chat_history: [] },
  ];
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      if (sql.includes('FROM user_sessions')) return { rows: [adminUser], rowCount: 1 };
      enquiryQueryCalls.push({ sql, values });
      return { rows, rowCount: rows.length };
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start property test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const response = await fetch(`${baseUrl}/api/properties/enquiries/admin?limit=2&beforeCreatedAt=2026-12-18T04%3A00%3A00.000Z&beforeId=123e4567-e89b-42d3-a456-426614174099`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session` },
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control') || '', /no-store/);
    const body = await response.json() as {
      enquiries: Array<{ id: string }>;
      hasMore: boolean;
      nextCursor: { createdAt: string; id: string } | null;
    };
    assert.deepEqual(body.enquiries.map((item) => item.id), rows.slice(0, 2).map((item) => item.id));
    assert.equal(body.hasMore, true);
    assert.deepEqual(body.nextCursor, { createdAt: rows[1].created_at.toISOString(), id: rows[1].id });
    assert.equal(enquiryQueryCalls.length, 1);
    assert.match(enquiryQueryCalls[0].sql, /\(l\.created_at, l\.id\) < \(\$2::timestamptz, \$3\)/);
    assert.match(enquiryQueryCalls[0].sql, /ORDER BY l\.created_at DESC, l\.id DESC/);
    assert.deepEqual(enquiryQueryCalls[0].values, [
      3,
      '2026-12-18T04:00:00.000Z',
      '123e4567-e89b-42d3-a456-426614174099',
    ]);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('admin property enquiry pagination rejects incomplete cursors before querying leads', async () => {
  let enquiryQueries = 0;
  const adminUser = {
    id: '123e4567-e89b-42d3-a456-426614174099',
    email: 'admin@example.test',
    full_name: 'Test Admin',
    phone: null,
    company_name: null,
    role: 'admin',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions')) return { rows: [adminUser], rowCount: 1 };
      enquiryQueries += 1;
      return { rows: [], rowCount: 0 };
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start property test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const response = await fetch(`${baseUrl}/api/properties/enquiries/admin?beforeCreatedAt=2026-12-18T04%3A00%3A00.000Z`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session` },
    });
    assert.equal(response.status, 400);
    const nonCanonicalTimestamp = await fetch(`${baseUrl}/api/properties/enquiries/admin?beforeCreatedAt=December%2018%202026&beforeId=123e4567-e89b-42d3-a456-426614174099`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session` },
    });
    assert.equal(nonCanonicalTimestamp.status, 400);
    assert.equal(enquiryQueries, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('admin enquiry status and note mutations reject cross-origin and invalid-ID requests before database writes', async () => {
  await withPropertyServer(async (baseUrl, poolState) => {
    const validId = '123e4567-e89b-42d3-a456-426614174000';
    const crossOriginHeaders = {
      'Content-Type': 'application/json',
      Origin: 'https://attacker.example',
      Cookie: `${SESSION_COOKIE_NAME}=test-session`,
    };
    const sameOriginHeaders = {
      ...crossOriginHeaders,
      Origin: baseUrl,
    };

    const crossOriginStatus = await fetch(`${baseUrl}/api/properties/enquiries/admin/${validId}/status`, {
      method: 'PATCH',
      headers: crossOriginHeaders,
      body: JSON.stringify({ status: 'Contacted' }),
    });
    assert.equal(crossOriginStatus.status, 403);
    assert.match(crossOriginStatus.headers.get('cache-control') || '', /no-store/);

    const crossOriginNote = await fetch(`${baseUrl}/api/properties/enquiries/admin/${validId}/notes`, {
      method: 'POST',
      headers: crossOriginHeaders,
      body: JSON.stringify({ message: 'Internal follow-up' }),
    });
    assert.equal(crossOriginNote.status, 403);
    assert.match(crossOriginNote.headers.get('cache-control') || '', /no-store/);

    const invalidStatusId = await fetch(`${baseUrl}/api/properties/enquiries/admin/not-a-uuid/status`, {
      method: 'PATCH',
      headers: sameOriginHeaders,
      body: JSON.stringify({ status: 'Contacted' }),
    });
    assert.equal(invalidStatusId.status, 400);
    assert.match(invalidStatusId.headers.get('cache-control') || '', /no-store/);

    const invalidNoteId = await fetch(`${baseUrl}/api/properties/enquiries/admin/not-a-uuid/notes`, {
      method: 'POST',
      headers: sameOriginHeaders,
      body: JSON.stringify({ message: 'Internal follow-up' }),
    });
    assert.equal(invalidNoteId.status, 400);
    assert.match(invalidNoteId.headers.get('cache-control') || '', /no-store/);
    assert.equal(poolState.getConnectCalls(), 0);
  });
});

test('admin enquiry mutations reject invalid status and blank notes before opening a transaction', async () => {
  await withPropertyServer(async (baseUrl, poolState) => {
    const validId = '123e4567-e89b-42d3-a456-426614174000';
    const headers = {
      'Content-Type': 'application/json',
      Origin: baseUrl,
      Cookie: `${SESSION_COOKIE_NAME}=test-session`,
    };

    const invalidStatus = await fetch(`${baseUrl}/api/properties/enquiries/admin/${validId}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'Delete Everything' }),
    });
    assert.equal(invalidStatus.status, 400);

    const blankNote = await fetch(`${baseUrl}/api/properties/enquiries/admin/${validId}/notes`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ message: '   ' }),
    });
    assert.equal(blankNote.status, 400);
    assert.equal(poolState.getConnectCalls(), 0);
  });
});

test('property create and update roll back when their audit records cannot be written', async () => {
  const adminUser = {
    id: '123e4567-e89b-42d3-a456-426614174099',
    email: 'admin@example.test',
    full_name: 'Test Admin',
    phone: null,
    company_name: null,
    role: 'admin',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const propertyId = '123e4567-e89b-42d3-a456-426614174000';
  const propertyRow = {
    id: propertyId,
    title: propertyInput.title,
    category: propertyInput.category,
    location: propertyInput.location,
    plot_area: propertyInput.plotArea,
    built_up_area: propertyInput.builtUpArea,
    asking_price: null,
    availability: propertyInput.availability,
    image_url: '',
    additional_images: [],
    description: propertyInput.description,
    features: propertyInput.features,
    is_sample: false,
    is_published: false,
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    updated_at: new Date('2026-12-18T00:00:00.000Z'),
  };
  const transactions: string[][] = [];
  let released = 0;
  const pool = {
    query: async (sql: string) => sql.includes('FROM user_sessions')
      ? { rows: [adminUser], rowCount: 1 }
      : { rows: [], rowCount: 0 },
    connect: async () => {
      const statements: string[] = [];
      transactions.push(statements);
      return {
        query: async (sql: string) => {
          statements.push(sql.trim());
          if (sql.includes('INSERT INTO property_listings') || sql.includes('UPDATE property_listings')) {
            return { rows: [propertyRow], rowCount: 1 };
          }
          if (sql.includes('INSERT INTO audit_log')) throw new Error('Audit storage unavailable');
          return { rows: [], rowCount: 1 };
        },
        release: () => { released += 1; },
      };
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start property test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const headers = {
    'Content-Type': 'application/json',
    Origin: baseUrl,
    Cookie: `${SESSION_COOKIE_NAME}=test-session`,
  };
  try {
    const create = await fetch(`${baseUrl}/api/properties`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ property: propertyInput }),
    });
    assert.equal(create.status, 503);

    const update = await fetch(`${baseUrl}/api/properties/${propertyId}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ property: propertyInput }),
    });
    assert.equal(update.status, 503);

    assert.equal(transactions.length, 2);
    for (const statements of transactions) {
      assert.equal(statements[0], 'BEGIN');
      assert.ok(statements.some((sql) => sql.includes('property_listings')));
      assert.ok(statements.some((sql) => sql.includes('INSERT INTO audit_log')));
      assert.ok(statements.includes('ROLLBACK'));
      assert.equal(statements.includes('COMMIT'), false);
    }
    assert.equal(released, 2);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('admin property delete audits the deletion in the same committed transaction', async () => {
  const statements: string[] = [];
  let released = false;
  const deletedId = '123e4567-e89b-42d3-a456-426614174010';
  const adminUser = {
    id: '123e4567-e89b-42d3-a456-426614174099',
    email: 'admin@example.test',
    full_name: 'Test Admin',
    phone: null,
    company_name: null,
    role: 'admin',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      statements.push(sql.trim());
      if (sql.includes('DELETE FROM property_listings')) {
        assert.deepEqual(values, [deletedId]);
        return { rows: [{ id: deletedId, title: 'Test Industrial Plot' }], rowCount: 1 };
      }
      if (sql.includes("VALUES ($1, 'property.deleted'")) {
        assert.equal(values?.[0], adminUser.id);
        assert.equal(values?.[1], deletedId);
        assert.deepEqual(JSON.parse(String(values?.[2])), { title: 'Test Industrial Plot' });
      }
      return { rows: [], rowCount: 1 };
    },
    release: () => { released = true; },
  };
  const pool = {
    query: async (sql: string) => sql.includes('FROM user_sessions')
      ? { rows: [adminUser], rowCount: 1 }
      : { rows: [], rowCount: 0 },
    connect: async () => client,
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start property test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const response = await fetch(`${baseUrl}/api/properties/${deletedId}`, {
      method: 'DELETE',
      headers: { Origin: baseUrl, Cookie: `${SESSION_COOKIE_NAME}=test-session` },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { success: true });
    const beginIndex = statements.findIndex((sql) => sql === 'BEGIN');
    const deleteIndex = statements.findIndex((sql) => sql.includes('DELETE FROM property_listings'));
    const auditIndex = statements.findIndex((sql) => sql.includes("VALUES ($1, 'property.deleted'"));
    const commitIndex = statements.findIndex((sql) => sql === 'COMMIT');
    assert.ok(beginIndex >= 0);
    assert.ok(deleteIndex > beginIndex);
    assert.ok(auditIndex > deleteIndex);
    assert.ok(commitIndex > auditIndex);
    assert.equal(statements.includes('ROLLBACK'), false);
    assert.equal(released, true);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('admin property delete rolls back when the audit record cannot be written', async () => {
  const statements: string[] = [];
  const adminUser = {
    id: '123e4567-e89b-42d3-a456-426614174099',
    email: 'admin@example.test',
    full_name: 'Test Admin',
    phone: null,
    company_name: null,
    role: 'admin',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const client = {
    query: async (sql: string) => {
      statements.push(sql.trim());
      if (sql.includes('DELETE FROM property_listings')) {
        return { rows: [{ id: '123e4567-e89b-42d3-a456-426614174010', title: 'Test Industrial Plot' }], rowCount: 1 };
      }
      if (sql.includes("VALUES ($1, 'property.deleted'")) throw new Error('Audit storage unavailable');
      return { rows: [], rowCount: 1 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => sql.includes('FROM user_sessions')
      ? { rows: [adminUser], rowCount: 1 }
      : { rows: [], rowCount: 0 },
    connect: async () => client,
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start property test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const response = await fetch(`${baseUrl}/api/properties/123e4567-e89b-42d3-a456-426614174010`, {
      method: 'DELETE',
      headers: { Origin: baseUrl, Cookie: `${SESSION_COOKIE_NAME}=test-session` },
    });
    assert.equal(response.status, 503);
    assert.ok(statements.includes('BEGIN'));
    assert.ok(statements.some((sql) => sql.includes('DELETE FROM property_listings')));
    assert.ok(statements.some((sql) => sql.includes("VALUES ($1, 'property.deleted'")));
    assert.ok(statements.includes('ROLLBACK'));
    assert.equal(statements.includes('COMMIT'), false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('public contact form saves a contact_form lead and message transactionally', async () => {
  const statements: string[] = [];
  const lockValues: unknown[][] = [];
  let released = false;
  const createdAt = new Date('2026-12-19T12:00:00.000Z');
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      statements.push(sql.trim());
      if (sql.includes('pg_advisory_xact_lock')) lockValues.push(values ?? []);
      if (sql.includes('SELECT id, created_at FROM leads')) return { rows: [], rowCount: 0 };
      if (sql.includes('INSERT INTO leads')) {
        assert.deepEqual(values, ['Test Contact', '9876543210', 'Prefabrication', 'Sector 62, Noida', 'Not specified']);
        return { rows: [{ id: '423e4567-e89b-42d3-a456-426614174003', created_at: createdAt }], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO lead_messages')) {
        assert.deepEqual(values, ['423e4567-e89b-42d3-a456-426614174003', 'Need a site visit.']);
      }
      return { rows: [], rowCount: 1 };
    },
    release: () => { released = true; },
  };
  const pool = { connect: async () => client } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start contact form test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const response = await fetch(`${baseUrl}/api/properties/contact-leads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ lead: {
        name: 'Test Contact',
        phone: '+91 98765 43210',
        serviceRequired: 'Prefabrication',
        location: 'Sector 62, Noida',
        budget: 'Not specified',
        message: 'Need a site visit.',
      } }),
    });
    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), {
      success: true,
      leadId: '423e4567-e89b-42d3-a456-426614174003',
      createdAt: createdAt.toISOString(),
      duplicate: false,
    });
    const beginIndex = statements.indexOf('BEGIN');
    const leadIndex = statements.findIndex((sql) => sql.includes('INSERT INTO leads'));
    const messageIndex = statements.findIndex((sql) => sql.includes('INSERT INTO lead_messages'));
    const commitIndex = statements.indexOf('COMMIT');
    assert.ok(beginIndex >= 0 && leadIndex > beginIndex && messageIndex > leadIndex && commitIndex > messageIndex);
    assert.match(statements[leadIndex], /'contact_form'/);
    const lockIndex = statements.findIndex((sql) => sql.includes('pg_advisory_xact_lock'));
    const duplicateCheckIndex = statements.findIndex((sql) => sql.includes('SELECT id, created_at FROM leads'));
    assert.ok(lockIndex > beginIndex && duplicateCheckIndex > lockIndex && leadIndex > duplicateCheckIndex);
    assert.deepEqual(lockValues, [['contact_form:9876543210:prefabrication:sector 62, noida']]);
    assert.equal(released, true);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('public contact form returns the existing lead for a rapid duplicate submission', async () => {
  const statements: string[] = [];
  const createdAt = new Date('2026-12-19T12:00:00.000Z');
  const client = {
    query: async (sql: string) => {
      statements.push(sql.trim());
      if (sql.includes('SELECT id, created_at FROM leads')) {
        return { rows: [{ id: '423e4567-e89b-42d3-a456-426614174003', created_at: createdAt }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    release: () => undefined,
  };
  const pool = { connect: async () => client } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start duplicate contact test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const response = await fetch(`${baseUrl}/api/properties/contact-leads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ lead: {
        name: 'Test Contact', phone: '9876543210', serviceRequired: 'Prefabrication',
        location: 'Sector 62, Noida', budget: 'Not specified', message: 'Need a site visit.',
      } }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      success: true, leadId: '423e4567-e89b-42d3-a456-426614174003',
      createdAt: createdAt.toISOString(), duplicate: true,
    });
    assert.ok(statements.includes('COMMIT'));
    assert.equal(statements.some((sql) => sql.includes('INSERT INTO leads')), false);
    assert.equal(statements.some((sql) => sql.includes('INSERT INTO lead_messages')), false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('public contact form rejects invalid phone and cross-origin submissions before database writes', async () => {
  let connectCalls = 0;
  const pool = { connect: async () => { connectCalls += 1; throw new Error('Database should not be reached'); } } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start contact form test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const lead = { name: 'Test Contact', phone: '12345', serviceRequired: 'Prefabrication', location: 'Noida' };
  try {
    const invalid = await fetch(`${baseUrl}/api/properties/contact-leads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ lead }),
    });
    assert.equal(invalid.status, 400);
    const crossOrigin = await fetch(`${baseUrl}/api/properties/contact-leads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://attacker.example' },
      body: JSON.stringify({ lead: { ...lead, phone: '9876543210' } }),
    });
    assert.equal(crossOrigin.status, 403);
    assert.equal(connectCalls, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('admin enquiry CSV export requires an authenticated admin session', async () => {
  await withPropertyServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/properties/enquiries/admin/export.csv`);
    assert.equal(response.status, 401);
    assert.match(response.headers.get('cache-control') || '', /no-store/);
  });
});

test('admin enquiry CSV export validates filters and returns a no-store CSV for admins', async () => {
  await withPropertyServer(async (baseUrl) => {
    const headers = { Cookie: `${SESSION_COOKIE_NAME}=test-session` };
    const invalid = await fetch(`${baseUrl}/api/properties/enquiries/admin/export.csv?source=Unknown`, { headers });
    assert.equal(invalid.status, 400);
    assert.match(invalid.headers.get('cache-control') || '', /no-store/);

    const response = await fetch(`${baseUrl}/api/properties/enquiries/admin/export.csv?source=Property%20For%20Sale&status=All`, { headers });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') || '', /text\/csv/);
    assert.match(response.headers.get('cache-control') || '', /no-store/);
    assert.match(response.headers.get('content-disposition') || '', /attachment; filename="klickkar-enquiries-/);
    const csv = await response.text();
    assert.ok(csv.includes('"Name","Phone","Enquiry Type","Requirement","Location","Budget","Status","Created At"'));
  });
});

test('admin enquiry CSV export fails closed when its audit record cannot be written', async () => {
  await withPropertyServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/properties/enquiries/admin/export.csv`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session` },
    });
    assert.equal(response.status, 503);
    assert.match(response.headers.get('cache-control') || '', /no-store/);
    assert.match(response.headers.get('content-type') || '', /application\/json/);
    assert.equal((await response.text()).includes('"Name","Phone"'), false);
  }, true);
});

test('admin enquiry CSV export neutralizes spreadsheet formula cells', async () => {
  const adminUser = {
    id: '123e4567-e89b-42d3-a456-426614174099',
    email: 'admin@example.test',
    full_name: 'Test Admin',
    phone: null,
    company_name: null,
    role: 'admin',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions')) return { rows: [adminUser], rowCount: 1 };
      if (sql.includes('SELECT l.name')) return {
        rows: [{
          name: '=HYPERLINK("https://example.test")',
          phone: '  +cmd|/C calc',
          source: 'contact_form',
          service_required: '@SUM(1,1)',
          location: 'Noida',
          budget: '-1',
          status: 'New',
          created_at: new Date('2026-12-18T00:00:00.000Z'),
        }],
        rowCount: 1,
      };
      return { rows: [], rowCount: 1 };
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start CSV export test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const response = await fetch(`${baseUrl}/api/properties/enquiries/admin/export.csv`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session` },
    });
    assert.equal(response.status, 200);
    const csv = await response.text();
    assert.ok(csv.includes(`"'=HYPERLINK(""https://example.test"")"`));
    assert.ok(csv.includes("'  +cmd|/C calc"));
    assert.ok(csv.includes('"\'@SUM(1,1)"'));
    assert.ok(csv.includes('"\'-1"'));
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('public lead endpoints enforce independent five-attempt windows before payload validation', async () => {
  const pool = {
    connect: async () => {
      throw new Error('Database should not be reached for malformed lead submissions');
    },
  } as unknown as Pool;
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start property test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const routes = [
    { path: '/api/properties/enquiries', ip: '198.51.100.172' },
    { path: '/api/properties/contact-leads', ip: '198.51.100.173' },
    { path: '/api/properties/ai-leads', ip: '198.51.100.174' },
  ];
  try {
    for (const route of routes) {
      for (let attempt = 1; attempt <= 5; attempt += 1) {
        const response = await fetch(`${baseUrl}${route.path}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: baseUrl,
            'X-Forwarded-For': route.ip,
          },
          body: JSON.stringify({}),
        });
        assert.equal(response.status, 400, `${route.path} attempt ${attempt} should reach payload validation`);
      }
      const limited = await fetch(`${baseUrl}${route.path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: baseUrl,
          'X-Forwarded-For': route.ip,
        },
        body: JSON.stringify({}),
      });
      assert.equal(limited.status, 429, `${route.path} should reject the sixth attempt`);
    }
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('property enquiry rate limiter keeps IP buckets independent without a per-process capacity cap', async () => {
  const pool = { connect: async () => { throw new Error('Invalid payload must not reach the database.'); } } as unknown as Pool;
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool, 1));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start property test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const submit = (ip: string) => fetch(`${baseUrl}/api/properties/enquiries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl, 'X-Forwarded-For': ip },
    body: JSON.stringify({}),
  });
  try {
    assert.equal((await submit('198.51.100.200')).status, 400);
    assert.equal((await submit('198.51.100.201')).status, 400);
    for (let attempt = 0; attempt < 4; attempt += 1) {
      assert.equal((await submit('198.51.100.200')).status, 400);
    }
    assert.equal((await submit('198.51.100.200')).status, 429);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('AI lead capture returns the existing recent lead without inserting duplicate messages', async () => {
  const statements: string[] = [];
  let released = false;
  const existingLeadId = '323e4567-e89b-42d3-a456-426614174002';
  const client = {
    query: async (sql: string) => {
      statements.push(sql);
      if (sql.includes('SELECT id FROM leads')) return { rows: [{ id: existingLeadId }], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    },
    release: () => { released = true; },
  };
  const pool = {
    connect: async () => client,
    query: async () => ({ rows: [{ hit_count: 1 }], rowCount: 1 }),
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start property test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const response = await fetch(`${baseUrl}/api/properties/ai-leads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({
        lead: { name: 'Test Buyer', phone: '9876543210', serviceRequired: 'Industrial property', location: 'Noida', message: 'Interested again' },
      }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { success: true, leadId: existingLeadId, duplicate: true });
    assert.ok(statements.includes('COMMIT'));
    assert.equal(statements.some((sql) => sql.includes('INSERT INTO leads')), false);
    assert.equal(statements.some((sql) => sql.includes('INSERT INTO lead_messages')), false);
    assert.equal(released, true, 'the transaction connection must be released for duplicate submissions');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('non-admin accounts cannot read or mutate the admin property inventory', async () => {
  let authenticationLookups = 0;
  let transactionAttempts = 0;
  const providerRow = {
    id: '323e4567-e89b-42d3-a456-426614174002',
    email: 'provider@example.test',
    full_name: 'Test Provider',
    phone: null,
    company_name: null,
    role: 'provider',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions')) {
        authenticationLookups += 1;
        return { rows: [providerRow] };
      }
      throw new Error('Non-admin request must not reach the property inventory query');
    },
    connect: async () => {
      transactionAttempts += 1;
      throw new Error('Non-admin request must not open a property mutation transaction');
    },
  } as unknown as Pool;

  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start property test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const inventory = await fetch(`${baseUrl}/api/properties/admin`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=provider-session` },
    });
    assert.equal(inventory.status, 403);
    assert.match(inventory.headers.get('cache-control') || '', /no-store/);
    assert.equal(authenticationLookups, 1);

    const mutation = await fetch(`${baseUrl}/api/properties`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=provider-session`,
      },
      body: JSON.stringify({ property: propertyInput }),
    });
    assert.equal(mutation.status, 403);
    assert.match(mutation.headers.get('cache-control') || '', /no-store/);
    assert.equal(authenticationLookups, 2);
    assert.equal(transactionAttempts, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('property create returns a non-cacheable service error when the database connection is unavailable', async () => {
  const adminUser = {
    id: '123e4567-e89b-42d3-a456-426614174099',
    email: 'admin@example.test',
    full_name: 'Test Admin',
    phone: null,
    company_name: null,
    role: 'admin',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  let connectionAttempts = 0;
  const pool = {
    query: async (sql: string) => sql.includes('FROM user_sessions')
      ? { rows: [adminUser], rowCount: 1 }
      : { rows: [], rowCount: 0 },
    connect: async () => {
      connectionAttempts += 1;
      throw new Error('Database connection unavailable');
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start property test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const response = await fetch(`${baseUrl}/api/properties`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify({ property: propertyInput }),
    });
    assert.equal(response.status, 503);
    assert.match(response.headers.get('cache-control') || '', /no-store/);
    assert.deepEqual(await response.json(), { error: 'Unable to create property.' });
    assert.equal(connectionAttempts, 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('property update and delete return non-cacheable service errors when database connections are unavailable', async () => {
  const adminUser = {
    id: '123e4567-e89b-42d3-a456-426614174099',
    email: 'admin@example.test',
    full_name: 'Test Admin',
    phone: null,
    company_name: null,
    role: 'admin',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  let connectionAttempts = 0;
  const pool = {
    query: async (sql: string) => sql.includes('FROM user_sessions')
      ? { rows: [adminUser], rowCount: 1 }
      : { rows: [], rowCount: 0 },
    connect: async () => {
      connectionAttempts += 1;
      throw new Error('Database connection unavailable');
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start property test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const propertyId = '123e4567-e89b-42d3-a456-426614174000';
  const headers = {
    'Content-Type': 'application/json',
    Origin: baseUrl,
    Cookie: `${SESSION_COOKIE_NAME}=test-session`,
  };
  try {
    const update = await fetch(`${baseUrl}/api/properties/${propertyId}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ property: propertyInput }),
    });
    assert.equal(update.status, 503);
    assert.match(update.headers.get('cache-control') || '', /no-store/);
    assert.deepEqual(await update.json(), { error: 'Unable to update property.' });

    const remove = await fetch(`${baseUrl}/api/properties/${propertyId}`, {
      method: 'DELETE',
      headers: { Origin: baseUrl, Cookie: `${SESSION_COOKIE_NAME}=test-session` },
    });
    assert.equal(remove.status, 503);
    assert.match(remove.headers.get('cache-control') || '', /no-store/);
    assert.deepEqual(await remove.json(), { error: 'Unable to delete property.' });
    assert.equal(connectionAttempts, 2);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('property update and delete roll back and release connections when the listing does not exist', async () => {
  const statements: string[] = [];
  let releases = 0;
  const adminUser = {
    id: '123e4567-e89b-42d3-a456-426614174099',
    email: 'admin@example.test',
    full_name: 'Test Admin',
    phone: null,
    company_name: null,
    role: 'admin',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const client = {
    query: async (sql: string) => {
      statements.push(sql.replace(/\s+/g, ' ').trim());
      if (sql.includes('UPDATE property_listings')) return { rows: [], rowCount: 0 };
      if (sql.includes('DELETE FROM property_listings')) return { rows: [], rowCount: 0 };
      return { rows: [], rowCount: 1 };
    },
    release: () => { releases += 1; },
  };
  const pool = {
    query: async (sql: string) => sql.includes('FROM user_sessions')
      ? { rows: [adminUser], rowCount: 1 }
      : { rows: [], rowCount: 0 },
    connect: async () => client,
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start property test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const propertyId = '123e4567-e89b-42d3-a456-426614174000';
  const headers = {
    'Content-Type': 'application/json',
    Origin: baseUrl,
    Cookie: `${SESSION_COOKIE_NAME}=test-session`,
  };

  try {
    const update = await fetch(`${baseUrl}/api/properties/${propertyId}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ property: propertyInput }),
    });
    assert.equal(update.status, 404);
    assert.match(update.headers.get('cache-control') || '', /no-store/);
    assert.deepEqual(await update.json(), { error: 'Property not found.' });

    const remove = await fetch(`${baseUrl}/api/properties/${propertyId}`, {
      method: 'DELETE',
      headers: { Origin: baseUrl, Cookie: `${SESSION_COOKIE_NAME}=test-session` },
    });
    assert.equal(remove.status, 404);
    assert.match(remove.headers.get('cache-control') || '', /no-store/);
    assert.deepEqual(await remove.json(), { error: 'Property not found.' });

    assert.equal(statements.filter((sql) => sql === 'BEGIN').length, 2);
    assert.equal(statements.filter((sql) => sql === 'ROLLBACK').length, 2);
    assert.equal(statements.includes('COMMIT'), false);
    assert.equal(statements.some((sql) => sql.includes('INSERT INTO audit_log')), false);
    assert.equal(releases, 2);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('admin enquiry status and note changes roll back when audit logging fails', async () => {
  const statements: string[] = [];
  let releaseCount = 0;
  const adminRow = {
    id: '223e4567-e89b-42d3-a456-426614174001',
    email: 'admin@example.test',
    full_name: 'Test Admin',
    phone: null,
    company_name: null,
    role: 'admin',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions s')) return { rows: [adminRow], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    },
    connect: async () => ({
      query: async (sql: string) => {
        statements.push(sql);
        if (sql.includes('UPDATE leads')) {
          return { rows: [{ id: '123e4567-e89b-42d3-a456-426614174000', status: 'Contacted' }], rowCount: 1 };
        }
        if (sql.includes('INSERT INTO lead_messages')) {
          return { rows: [{ created_at: new Date('2026-12-23T00:00:00.000Z') }], rowCount: 1 };
        }
        if (sql.includes('INSERT INTO audit_log')) throw new Error('Simulated audit write failure');
        return { rows: [], rowCount: 1 };
      },
      release: () => { releaseCount += 1; },
    }),
  } as unknown as Pool;

  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start property test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const leadId = '123e4567-e89b-42d3-a456-426614174000';
  const headers = {
    'Content-Type': 'application/json',
    Origin: baseUrl,
    Cookie: `${SESSION_COOKIE_NAME}=test-session`,
  };

  try {
    const convertStatusResponse = await fetch(`${baseUrl}/api/properties/enquiries/admin/${leadId}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'Converted' }),
    });
    assert.equal(convertStatusResponse.status, 400);
    assert.deepEqual(await convertStatusResponse.json(), { error: 'Invalid lead status.' });

    const statusResponse = await fetch(`${baseUrl}/api/properties/enquiries/admin/${leadId}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'Qualified' }),
    });
    assert.equal(statusResponse.status, 503);
    assert.equal(statusResponse.headers.get('cache-control'), 'no-store');

    const noteResponse = await fetch(`${baseUrl}/api/properties/enquiries/admin/${leadId}/notes`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ message: 'Follow up with the customer.' }),
    });
    assert.equal(noteResponse.status, 503);
    assert.equal(noteResponse.headers.get('cache-control'), 'no-store');

    assert.equal(statements.filter((sql) => sql === 'BEGIN').length, 2);
    assert.equal(statements.filter((sql) => sql === 'ROLLBACK').length, 2);
    assert.equal(statements.includes('COMMIT'), false);
    assert.equal(statements.filter((sql) => sql.includes('INSERT INTO audit_log')).length, 2);
    assert.equal(statements.filter((sql) => sql.includes('INSERT INTO lead_messages')).length, 1);
    assert.equal(releaseCount, 2);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('public enquiry and lead endpoints reject oversized fields and chat history instead of truncating', async () => {
  let connectCalls = 0;
  const pool = {
    query: async () => ({ rows: [{ hit_count: 1 }], rowCount: 1 }),
    connect: async () => { connectCalls += 1; throw new Error('Invalid lead input must not reach database writes'); },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start property test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const validLead = { name: 'Test Buyer', phone: '9876543210', serviceRequired: 'Industrial property', location: 'Noida', message: 'Interested' };
  const cases = [
    { path: '/api/properties/enquiries', body: { enquiry: { ...validLead, message: 'x'.repeat(2001) } } },
    { path: '/api/properties/contact-leads', body: { lead: { ...validLead, location: 'x'.repeat(241) } } },
    { path: '/api/properties/ai-leads', body: { lead: { ...validLead, chatHistory: Array(21).fill({ sender: 'user', message: 'hello' }) } } },
    { path: '/api/properties/ai-leads', body: { lead: { ...validLead, chatHistory: [{ sender: 'user', message: 'x'.repeat(2001) }] } } },
  ];
  try {
    for (const item of cases) {
      const response = await fetch(`${baseUrl}${item.path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: baseUrl },
        body: JSON.stringify(item.body),
      });
      assert.equal(response.status, 400, `Expected oversized input to be rejected for ${item.path}`);
    }
    assert.equal(connectCalls, 0, 'invalid lead fields must be rejected before opening a write connection');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test('property enquiry deduplication is scoped to the same phone, property and location', async () => {
  const statements: string[] = [];
  const lockKeys: string[] = [];
  const insertedLocations: string[] = [];
  const leadIds: Record<string, string> = {
    Noida: '323e4567-e89b-42d3-a456-426614174003',
    Delhi: '423e4567-e89b-42d3-a456-426614174004',
  };
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      statements.push(sql);
      if (sql.includes('pg_advisory_xact_lock')) lockKeys.push(String(values?.[0] ?? ''));
      if (sql.includes('SELECT id FROM leads')) {
        const location = String(values?.[2] ?? '');
        const existingLocation = insertedLocations.find((inserted) => inserted.toLowerCase() === location.toLowerCase());
        return existingLocation
          ? { rows: [{ id: leadIds[existingLocation] }], rowCount: 1 }
          : { rows: [], rowCount: 0 };
      }
      if (sql.includes('INSERT INTO leads')) {
        const location = String(values?.[3] ?? '');
        insertedLocations.push(location);
        return { rows: [{ id: leadIds[location] }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async () => ({ rows: [{ hit_count: 1 }], rowCount: 1 }),
    connect: async () => client,
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start property test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const submit = (location: string) => fetch(`${baseUrl}/api/properties/enquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ enquiry: {
        name: 'Test Buyer',
        phone: '9876543210',
        serviceRequired: 'Property: Test Industrial Plot (Industrial Property)',
        location,
        budget: 'Price on Request',
        message: 'Interested in a site visit.',
      } }),
    });
    const first = await submit('Noida');
    assert.equal(first.status, 201);
    assert.deepEqual(await first.json(), { success: true, leadId: leadIds.Noida });
    const second = await submit('Noida');
    assert.equal(second.status, 200);
    assert.deepEqual(await second.json(), { success: true, leadId: leadIds.Noida, duplicate: true });
    const caseVariant = await submit('NOIDA');
    assert.equal(caseVariant.status, 200, 'location matching must be case-insensitive');
    assert.deepEqual(await caseVariant.json(), { success: true, leadId: leadIds.Noida, duplicate: true });
    const third = await submit('Delhi');
    assert.equal(third.status, 201, 'a distinct location must create a separate property enquiry');
    assert.deepEqual(await third.json(), { success: true, leadId: leadIds.Delhi });
    const fourth = await submit('Delhi');
    assert.equal(fourth.status, 200);
    assert.deepEqual(await fourth.json(), { success: true, leadId: leadIds.Delhi, duplicate: true });
    const lockStatements = statements.filter((sql) => sql.includes('pg_advisory_xact_lock'));
    assert.equal(lockStatements.length, 5);
    assert.deepEqual(lockKeys, [
      '9876543210:property: test industrial plot (industrial property):noida',
      '9876543210:property: test industrial plot (industrial property):noida',
      '9876543210:property: test industrial plot (industrial property):noida',
      '9876543210:property: test industrial plot (industrial property):delhi',
      '9876543210:property: test industrial plot (industrial property):delhi',
    ]);
    assert.equal(new Set(lockKeys).size, 2, 'different locations must use distinct concurrency locks');
    assert.ok(statements.some((sql) => sql.includes('lower(location) = lower($3)')));
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
  assert.equal(statements.filter((sql) => sql.includes('INSERT INTO leads')).length, 2);
  assert.equal(statements.filter((sql) => sql.includes('INSERT INTO lead_messages')).length, 2);
});


test('admin can update a property lead status with an audit record', async () => {
  const statements: string[] = [];
  let releases = 0;
  const adminRow = {
    id: '223e4567-e89b-42d3-a456-426614174001',
    email: 'admin@example.test',
    full_name: 'Test Admin',
    phone: null,
    company_name: null,
    role: 'admin',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const leadId = '123e4567-e89b-42d3-a456-426614174000';
  const client = {
    query: async (sql: string) => {
      statements.push(sql.replace(/\\s+/g, ' ').trim());
      if (sql.includes('UPDATE leads')) return { rows: [{ id: leadId, status: 'Qualified' }], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    },
    release: () => { releases += 1; },
  };
  const pool = {
    query: async (sql: string) => sql.includes('FROM user_sessions s')
      ? { rows: [adminRow], rowCount: 1 }
      : { rows: [], rowCount: 0 },
    connect: async () => client,
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start property test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const response = await fetch(`${baseUrl}/api/properties/enquiries/admin/${leadId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: `${SESSION_COOKIE_NAME}=test-session`,
      },
      body: JSON.stringify({ status: 'Qualified' }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { success: true, status: 'Qualified' });
    assert.match(response.headers.get('cache-control') || '', /no-store/);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
  assert.equal(statements.filter((sql) => sql === 'BEGIN').length, 1);
  assert.equal(statements.filter((sql) => sql.includes('UPDATE leads')).length, 1);
  assert.equal(statements.filter((sql) => sql.includes('INSERT INTO audit_log')).length, 1);
  assert.equal(statements.filter((sql) => sql === 'COMMIT').length, 1);
  assert.equal(statements.filter((sql) => sql === 'ROLLBACK').length, 0);
  assert.equal(releases, 1);
});


test('admin can assign a property lead only to an active provider and audit the change', async () => {
  const statements: string[] = [];
  let releases = 0;
  const adminRow = {
    id: '223e4567-e89b-42d3-a456-426614174001',
    email: 'admin@example.test',
    full_name: 'Test Admin',
    phone: null,
    company_name: null,
    role: 'admin',
    status: 'active',
    password_hash: 'not-used',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const leadId = '123e4567-e89b-42d3-a456-426614174000';
  const providerId = '323e4567-e89b-42d3-a456-426614174002';
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      statements.push(sql.replace(/\\s+/g, ' ').trim());
      if (sql.includes('SELECT id FROM user_accounts')) {
        return values?.[0] === providerId
          ? { rows: [{ id: providerId }], rowCount: 1 }
          : { rows: [], rowCount: 0 };
      }
      if (sql.includes('UPDATE leads')) return { rows: [{ id: leadId, assigned_to: providerId }], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    },
    release: () => { releases += 1; },
  };
  const pool = {
    query: async (sql: string) => sql.includes('FROM user_sessions s')
      ? { rows: [adminRow], rowCount: 1 }
      : { rows: [], rowCount: 0 },
    connect: async () => client,
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start property test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const assign = (assignedTo: string) => fetch(`${baseUrl}/api/properties/enquiries/admin/${leadId}/assignee`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Origin: baseUrl,
      Cookie: `${SESSION_COOKIE_NAME}=test-session`,
    },
    body: JSON.stringify({ assignedTo }),
  });
  try {
    const response = await assign(providerId);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { success: true, assignedTo: providerId });
    assert.ok(statements.some((sql) => sql.includes("status = 'active' FOR SHARE")), 'provider active status must stay locked until assignment commits');

    const rejected = await assign('423e4567-e89b-42d3-a456-426614174003');
    assert.equal(rejected.status, 400);
    assert.deepEqual(await rejected.json(), { error: 'Only active provider accounts can be assigned to leads.' });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
  assert.equal(statements.filter((sql) => sql === 'BEGIN').length, 2);
  assert.equal(statements.filter((sql) => sql.includes('UPDATE leads')).length, 1);
  assert.equal(statements.filter((sql) => sql.includes('INSERT INTO audit_log')).length, 1);
  assert.equal(statements.filter((sql) => sql === 'COMMIT').length, 1);
  assert.equal(statements.filter((sql) => sql === 'ROLLBACK').length, 1);
  assert.equal(releases, 2);
});

test('public property marketplace only queries published listings that are available for sale', async () => {
  let querySql = '';
  let queryValues: unknown[] | undefined;
  const publishedRow = {
    id: '923e4567-e89b-42d3-a456-426614174009',
    title: 'Published Industrial Plot',
    category: 'Industrial Property',
    location: 'Noida',
    plot_area: '1000 sq yd',
    built_up_area: '',
    asking_price: '125000.00',
    availability: 'Available for Sale',
    image_url: 'https://example.test/property.jpg',
    additional_images: [],
    description: 'Published listing',
    features: ['Road access'],
    is_sample: false,
    is_published: true,
    created_at: new Date('2026-12-27T10:00:00.000Z'),
    updated_at: new Date('2026-12-27T11:00:00.000Z'),
  };
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      querySql = sql;
      queryValues = values;
      return { rows: [publishedRow], rowCount: 1 };
    },
  } as unknown as Pool;
  const app = express();
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start public property test server');
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/properties`);
    assert.equal(response.status, 200);
    const body = await response.json() as { properties: Array<{ id: string; askingPrice: number; isPublished: boolean }> };
    assert.deepEqual(body.properties.map((property) => property.id), [publishedRow.id]);
    assert.equal(body.properties[0].askingPrice, 125000);
    assert.equal(body.properties[0].isPublished, true);
    assert.match(querySql, /WHERE is_published = true AND availability = \$1/);
    assert.match(querySql, /ORDER BY updated_at DESC/);
    assert.deepEqual(queryValues, ['Available for Sale']);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});



test('provider assigned leads endpoint returns only leads assigned to the authenticated provider', async () => {
  const providerId = '123e4567-e89b-42d3-a456-426614174099';
  const leadRows = [{
    id: '123e4567-e89b-42d3-a456-426614174001',
    name: 'Test Customer',
    phone: '9876543210',
    service_required: '6x6 Guard Cabin',
    location: 'Noida Sector 64',
    budget: '50000',
    status: 'New',
    source: 'contact_form',
    created_at: new Date('2027-01-02T10:00:00.000Z'),
    updated_at: new Date('2027-01-02T10:00:00.000Z'),
    assigned_at: new Date('2027-01-02T10:05:00.000Z'),
    assigned_by_name: 'Test Admin',
  }];
  const leadQueries: Array<{ sql: string; values?: unknown[] }> = [];
  const providerUser = {
    id: providerId,
    email: 'partner@example.test',
    full_name: 'Test Partner',
    phone: null,
    company_name: null,
    avatar_preset: null,
    role: 'provider',
    status: 'active',
    created_at: new Date('2026-12-18T00:00:00.000Z'),
    last_login_at: null,
  };
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      if (sql.includes('FROM user_sessions')) return { rows: [providerUser], rowCount: 1 };
      leadQueries.push({ sql, values });
      return { rows: leadRows, rowCount: leadRows.length };
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start property test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const response = await fetch(`${baseUrl}/api/properties/enquiries/assigned?providerId=123e4567-e89b-42d3-a456-426614174000`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=test-session` },
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control') || '', /no-store/);
    const body = await response.json() as { leads: Array<{ id: string; name: string; assigned_at: string; assigned_by_name: string }> };
    assert.deepEqual(body.leads.map((lead) => lead.id), [leadRows[0].id]);
    assert.equal(body.leads[0].name, 'Test Customer');
    assert.equal(body.leads[0].assigned_at, '2027-01-02T10:05:00.000Z');
    assert.equal(body.leads[0].assigned_by_name, 'Test Admin');
    assert.equal(leadQueries.length, 1);
    assert.match(leadQueries[0].sql, /WHERE l\.assigned_to = \$1/);
    assert.match(leadQueries[0].sql, /al\.metadata->>'assignedTo' = \$2/);
    assert.match(leadQueries[0].sql, /LEFT JOIN LATERAL/);
    assert.match(leadQueries[0].sql, /l\.source IN \('property_marketplace', 'ai_chat', 'contact_form'\)/);
    assert.deepEqual(leadQueries[0].values, [providerId, providerId]);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('provider assigned leads endpoint rejects unauthenticated access before querying leads', async () => {
  let leadQueries = 0;
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('FROM user_sessions')) return { rows: [], rowCount: 0 };
      leadQueries += 1;
      return { rows: [], rowCount: 0 };
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/properties', createPropertyRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start property test server');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const response = await fetch(`${baseUrl}/api/properties/enquiries/assigned`);
    assert.equal(response.status, 401);
    assert.match(response.headers.get('cache-control') || '', /no-store/);
    assert.equal(leadQueries, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
