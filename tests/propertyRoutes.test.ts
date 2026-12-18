import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import type { Pool } from 'pg';
import { createPropertyRouter } from '../src/server/propertyRoutes.ts';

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

function createAdminPool() {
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
    query: async () => ({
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
    }),
    connect: async () => {
      connectCalls += 1;
      return client;
    },
  } as unknown as Pool;
  return { pool, getConnectCalls: () => connectCalls };
}

async function withPropertyServer(run: (baseUrl: string, poolState: ReturnType<typeof createAdminPool>) => Promise<void>) {
  const poolState = createAdminPool();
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

test('admin can create a property without a route ID', async () => {
  await withPropertyServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/properties`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: 'klickkar_session=test-session',
      },
      body: JSON.stringify({ property: propertyInput }),
    });
    assert.equal(response.status, 201);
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
        Cookie: 'klickkar_session=test-session',
      },
      body: JSON.stringify({ property: propertyInput }),
    });
    assert.equal(response.status, 400);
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
        Cookie: 'klickkar_session=test-session',
      },
      body: JSON.stringify({ property: propertyInput }),
    });
    assert.equal(response.status, 403);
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
        Cookie: 'klickkar_session=test-session',
      },
      body: JSON.stringify({ property: { ...propertyInput, askingPrice: true } }),
    });
    assert.equal(invalidPrice.status, 400);

    const credentialImage = await fetch(`${baseUrl}/api/properties`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: 'klickkar_session=test-session',
      },
      body: JSON.stringify({
        property: { ...propertyInput, imageUrl: 'https://user:password@example.com/property.jpg' },
      }),
    });
    assert.equal(credentialImage.status, 400);
    assert.equal(poolState.getConnectCalls(), 0);
  });
});
