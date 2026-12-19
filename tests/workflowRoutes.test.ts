import assert from 'node:assert/strict';
import test from 'node:test';
import { parseLeadConversionInput } from '../src/server/workflowRoutes.ts';

test('accepts a configured service mapping', () => {
  assert.deepEqual(
    parseLeadConversionInput({ serviceName: 'Gate Automation', serviceCategory: 'Automation' }),
    { serviceName: 'Gate Automation', serviceCategory: 'Automation' },
  );
});

test('rejects missing service mapping fields', () => {
  assert.equal(parseLeadConversionInput({ serviceName: 'Gate Automation' }), null);
  assert.equal(parseLeadConversionInput({ serviceCategory: 'Automation' }), null);
});

test('rejects arrays and non-object payloads', () => {
  assert.equal(parseLeadConversionInput([]), null);
  assert.equal(parseLeadConversionInput('Gate Automation'), null);
  assert.equal(parseLeadConversionInput(null), null);
});

test('trims service mapping and enforces bounded field lengths', () => {
  assert.deepEqual(
    parseLeadConversionInput({ serviceName: ' Gate Automation ', serviceCategory: ' Automation ' }),
    { serviceName: 'Gate Automation', serviceCategory: 'Automation' },
  );
  assert.equal(parseLeadConversionInput({ serviceName: 'x'.repeat(181), serviceCategory: 'Automation' }), null);
});
