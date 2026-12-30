import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('Render liveness and database readiness routes stay mounted before API parsing', async () => {
  const source = await readFile(new URL('../server.ts', import.meta.url), 'utf8');

  const healthRoute = "app.get('/healthz', createLivenessHandler());";
  const readyRoute = "app.get('/readyz', createReadinessHandler(checkDatabaseConnection));";
  const apiJsonParser = 'app.use(express.json({';

  const healthIndex = source.indexOf(healthRoute);
  const readyIndex = source.indexOf(readyRoute);
  const parserIndex = source.indexOf(apiJsonParser);

  assert.notEqual(healthIndex, -1, 'Render health check path /healthz must resolve to the liveness handler');
  assert.notEqual(readyIndex, -1, 'Database readiness path /readyz must resolve to the readiness handler');
  assert.notEqual(parserIndex, -1, 'The API JSON parser must remain registered');

  assert.ok(healthIndex < parserIndex, 'Liveness must stay independent of API request parsing');
  assert.ok(readyIndex < parserIndex, 'Readiness must stay independent of API request parsing');
});
