import assert from 'node:assert/strict';
import test from 'node:test';

test('invoice PDF does not assume Uttar Pradesh as the place of supply when missing', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/utils/pdfGenerator.ts', import.meta.url), 'utf8');

  assert.ok(source.includes("doc.text(invoice.placeOfSupply || 'Not specified', 150, 42);"));
  assert.ok(!source.includes("invoice.placeOfSupply || '09-Uttar Pradesh'"));
});
