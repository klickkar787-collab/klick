import { createHash, createHmac } from 'node:crypto';

export const PROFILE_AVATAR_MAX_BYTES = 5 * 1024 * 1024;
export const SITE_VISIT_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const SITE_VISIT_PHOTO_MAX_COUNT = 12;
export const PROFILE_AVATAR_CONTENT_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export interface StoredProfileAvatar {
  contentType: string;
  bytes: Buffer;
}

export interface ProfileAvatarStorage {
  put(userId: string, contentType: string, bytes: Buffer): Promise<void>;
  get(userId: string): Promise<StoredProfileAvatar | null>;
}

export interface StoredSiteVisitPhoto {
  contentType: string;
  bytes: Buffer;
}

export interface SiteVisitPhotoStorage {
  put(bookingId: string, photoId: string, contentType: string, bytes: Buffer): Promise<void>;
  get(bookingId: string, photoId: string): Promise<StoredSiteVisitPhoto | null>;
  delete(bookingId: string, photoId: string): Promise<void>;
}

type StorageConfig = {
  accessKey: string;
  secretKey: string;
  endpoint: URL;
  region: string;
  bucket: string;
};

function getStorageConfig(): StorageConfig | null {
  const accessKey = process.env.AWS_ACCESS_KEY_ID?.trim();
  const secretKey = process.env.AWS_SECRET_ACCESS_KEY?.trim();
  const endpointValue = process.env.AWS_ENDPOINT_URL_S3?.trim();
  const region = process.env.AWS_REGION?.trim();
  const bucket = process.env.NEON_STORAGE_BUCKET?.trim();

  if (!accessKey || !secretKey || !endpointValue || !region || !bucket) return null;

  const endpoint = new URL(endpointValue);
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error('Profile avatar storage endpoint is invalid.');
  }

  return { accessKey, secretKey, endpoint, region, bucket };
}

function sha256(value: Buffer | string): string {
  return createHash('sha256').update(value).digest('hex');
}

function hmac(key: Buffer | string, value: string): Buffer {
  return createHmac('sha256', key).update(value).digest();
}

function awsEncodeSegment(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function isStorageUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function getObjectPath(config: StorageConfig, userId: string): string {
  if (!isStorageUuid(userId)) {
    throw new Error('Profile avatar account identifier is invalid.');
  }
  const prefix = config.endpoint.pathname.replace(/\/+$/, '');
  return `${prefix}/${awsEncodeSegment(config.bucket)}/profile-avatars/${awsEncodeSegment(userId)}/profile`;
}

function getSiteVisitPhotoObjectPath(config: StorageConfig, bookingId: string, photoId: string): string {
  if (!isStorageUuid(bookingId) || !isStorageUuid(photoId)) {
    throw new Error('Site visit photo identifier is invalid.');
  }
  const prefix = config.endpoint.pathname.replace(/\/+$/, '');
  return `${prefix}/${awsEncodeSegment(config.bucket)}/site-visit-photos/${awsEncodeSegment(bookingId)}/${awsEncodeSegment(photoId)}`;
}

function signRequest(
  config: StorageConfig,
  method: 'GET' | 'PUT' | 'DELETE',
  objectPath: string,
  payloadHash: string,
  contentType?: string,
): { url: string; headers: Record<string, string> } {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const scope = `${dateStamp}/${config.region}/s3/aws4_request`;

  const headerValues: Record<string, string> = {
    host: config.endpoint.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (contentType) headerValues['content-type'] = contentType;

  const headerNames = Object.keys(headerValues).sort();
  const signedHeaders = headerNames.join(';');
  const canonicalHeaders = headerNames
    .map((name) => `${name}:${headerValues[name].trim().replace(/\s+/g, ' ')}\n`)
    .join('');
  const canonicalRequest = [
    method,
    objectPath,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    sha256(canonicalRequest),
  ].join('\n');

  const dateKey = hmac(`AWS4${config.secretKey}`, dateStamp);
  const regionKey = hmac(dateKey, config.region);
  const serviceKey = hmac(regionKey, 's3');
  const signingKey = hmac(serviceKey, 'aws4_request');
  const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex');
  const authorization = `AWS4-HMAC-SHA256 Credential=${config.accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    url: `${config.endpoint.origin}${objectPath}`,
    headers: {
      ...(contentType ? { 'content-type': contentType } : {}),
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      Authorization: authorization,
    },
  };
}

async function readBoundedResponseBytes(response: Response, maxBytes: number): Promise<Buffer | null> {
  const contentLength = response.headers.get('content-length');
  if (contentLength && /^\\d+$/.test(contentLength) && Number(contentLength) > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    return null;
  }

  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value?.byteLength) continue;
      if (value.byteLength > maxBytes - totalBytes) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      totalBytes += value.byteLength;
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }

  return totalBytes ? Buffer.concat(chunks, totalBytes) : null;
}

async function sendSignedStorageRequest(
  config: StorageConfig,
  method: 'GET' | 'PUT' | 'DELETE',
  objectPath: string,
  body?: Buffer,
  contentType?: string,
): Promise<Response> {
  const payloadHash = method === 'GET' ? 'UNSIGNED-PAYLOAD' : sha256(body || Buffer.alloc(0));
  const signed = signRequest(config, method, objectPath, payloadHash, method === 'PUT' ? contentType : undefined);
  return fetch(signed.url, {
    method,
    headers: signed.headers,
    ...(method === 'PUT' ? { body: new Uint8Array(body || Buffer.alloc(0)) } : {}),
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
}

async function sendStorageRequest(
  method: 'GET' | 'PUT',
  userId: string,
  body?: Buffer,
  contentType?: string,
): Promise<Response | null> {
  const config = getStorageConfig();
  if (!config) {
    if (method === 'GET') return null;
    throw new Error('Profile avatar storage is not configured.');
  }
  return sendSignedStorageRequest(config, method, getObjectPath(config, userId), body, contentType);
}

async function sendSiteVisitPhotoRequest(
  method: 'GET' | 'PUT' | 'DELETE',
  bookingId: string,
  photoId: string,
  body?: Buffer,
  contentType?: string,
): Promise<Response | null> {
  const config = getStorageConfig();
  if (!config) {
    if (method === 'GET') return null;
    throw new Error('Private site visit photo storage is not configured.');
  }
  const objectPath = getSiteVisitPhotoObjectPath(config, bookingId, photoId);
  return sendSignedStorageRequest(config, method, objectPath, body, contentType);
}

export const profileAvatarStorage: ProfileAvatarStorage = {
  async put(userId, contentType, bytes) {
    if (!PROFILE_AVATAR_CONTENT_TYPES.has(contentType)) {
      throw new Error('Profile photos must be JPG, PNG, or WebP images.');
    }
    const response = await sendStorageRequest('PUT', userId, bytes, contentType);
    if (!response?.ok) {
      throw new Error(`Profile avatar storage rejected the upload (HTTP ${response?.status ?? 'unavailable'}).`);
    }
  },

  async get(userId) {
    const response = await sendStorageRequest('GET', userId);
    if (!response || response.status === 404) return null;
    if (!response.ok) {
      throw new Error(`Profile avatar storage could not read the image (HTTP ${response.status}).`);
    }

    const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() || '';
    if (!PROFILE_AVATAR_CONTENT_TYPES.has(contentType)) return null;
    const bytes = await readBoundedResponseBytes(response, PROFILE_AVATAR_MAX_BYTES);
    if (!bytes) return null;
    return { contentType, bytes };
  },
};


export const siteVisitPhotoStorage: SiteVisitPhotoStorage = {
  async put(bookingId, photoId, contentType, bytes) {
    if (!PROFILE_AVATAR_CONTENT_TYPES.has(contentType)) {
      throw new Error('Site visit photos must be JPG, PNG, or WebP images.');
    }
    if (!bytes.length || bytes.length > SITE_VISIT_PHOTO_MAX_BYTES) {
      throw new Error('Site visit photos must be between 1 byte and 5 MB.');
    }
    const response = await sendSiteVisitPhotoRequest('PUT', bookingId, photoId, bytes, contentType);
    if (!response?.ok) {
      throw new Error(`Private site visit photo storage rejected the upload (HTTP ${response?.status ?? 'unavailable'}).`);
    }
  },

  async get(bookingId, photoId) {
    const response = await sendSiteVisitPhotoRequest('GET', bookingId, photoId);
    if (!response || response.status === 404) return null;
    if (!response.ok) {
      throw new Error(`Private site visit photo storage could not read the image (HTTP ${response.status}).`);
    }
    const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() || '';
    if (!PROFILE_AVATAR_CONTENT_TYPES.has(contentType)) return null;
    const bytes = await readBoundedResponseBytes(response, SITE_VISIT_PHOTO_MAX_BYTES);
    if (!bytes) return null;
    return { contentType, bytes };
  },

  async delete(bookingId, photoId) {
    const response = await sendSiteVisitPhotoRequest('DELETE', bookingId, photoId);
    if (!response?.ok && response?.status !== 404) {
      throw new Error(`Private site visit photo storage could not remove the object (HTTP ${response?.status ?? 'unavailable'}).`);
    }
  },
};
