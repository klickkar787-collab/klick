const STAGING_ORIGIN = 'https://klickkar-security-staging.onrender.com';
const baseUrl = process.env.STAGING_BASE_URL;

if (!baseUrl || new URL(baseUrl).origin !== STAGING_ORIGIN || baseUrl !== STAGING_ORIGIN) {
  throw new Error(`STAGING_BASE_URL must equal the approved staging origin: ${STAGING_ORIGIN}`);
}

const RETRIES = 30;
const RETRY_DELAY_MS = 5_000;
const TIMEOUT_MS = 10_000;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getWithRetry(path, expectedStatus, label) {
  let lastFailure = 'no response';
  for (let attempt = 1; attempt <= RETRIES; attempt += 1) {
    try {
      const response = await fetch(new URL(path, baseUrl), {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { Accept: path === '/' ? 'text/html' : 'application/json' },
      });
      const body = await response.text();
      if (response.status === expectedStatus) {
        return { response, body };
      }
      lastFailure = `HTTP ${response.status}: ${body.slice(0, 180)}`;
      // A new Render deploy may briefly return a proxy error or 404 while instances roll.
      if (![404, 429, 502, 503, 504].includes(response.status)) {
        throw new Error(`${label} returned unexpected ${lastFailure}`);
      }
    } catch (error) {
      if (error instanceof Error && error.message.startsWith(`${label} returned unexpected`)) throw error;
      lastFailure = error instanceof Error ? error.message : String(error);
    }
    if (attempt < RETRIES) await delay(RETRY_DELAY_MS);
  }
  throw new Error(`${label} did not return HTTP ${expectedStatus} after ${RETRIES} attempts: ${lastFailure}`);
}

function assertNoStore(response, label) {
  const value = response.headers.get('cache-control') || '';
  if (!/\bno-store\b/i.test(value)) {
    throw new Error(`${label} must include Cache-Control: no-store; received "${value}"`);
  }
}

const health = await getWithRetry('/healthz', 200, 'Liveness endpoint');
assertNoStore(health.response, 'Liveness endpoint');
if (health.response.headers.get('content-type')?.includes('application/json') !== true) {
  throw new Error('Liveness endpoint did not return JSON.');
}
if (JSON.parse(health.body).status !== 'ok') {
  throw new Error('Liveness endpoint returned an unexpected payload.');
}
console.log('PASS /healthz: HTTP 200, status=ok, no-store');

const readiness = await getWithRetry('/readyz', 200, 'Readiness endpoint');
assertNoStore(readiness.response, 'Readiness endpoint');
if (readiness.response.headers.get('content-type')?.includes('application/json') !== true) {
  throw new Error('Readiness endpoint did not return JSON.');
}
if (JSON.parse(readiness.body).status !== 'ready') {
  throw new Error('Readiness endpoint returned an unexpected payload.');
}
console.log('PASS /readyz: HTTP 200, status=ready, no-store');

const homepage = await getWithRetry('/', 200, 'Staging homepage');
if (!homepage.response.headers.get('content-type')?.includes('text/html')) {
  throw new Error('Staging homepage did not return HTML.');
}
if (!/<title>\s*KlickKar\b/i.test(homepage.body) || !homepage.body.includes('id="root"')) {
  throw new Error('Staging homepage is missing the KlickKar title or application root.');
}

const assetPaths = [...homepage.body.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)]
  .map((match) => match[1]);
const uniqueAssets = [...new Set(assetPaths)];
if (!uniqueAssets.some((asset) => asset.endsWith('.js')) || !uniqueAssets.some((asset) => asset.endsWith('.css'))) {
  throw new Error('Staging homepage did not reference both a JavaScript bundle and a CSS bundle.');
}
for (const assetPath of uniqueAssets) {
  const response = await fetch(new URL(assetPath, baseUrl), {
    method: 'GET',
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Asset ${assetPath} returned HTTP ${response.status}`);
  const content = await response.arrayBuffer();
  if (content.byteLength === 0) throw new Error(`Asset ${assetPath} was empty.`);
}
console.log(`PASS /: HTTP 200, KlickKar HTML, ${uniqueAssets.length} built JS/CSS assets served`);
