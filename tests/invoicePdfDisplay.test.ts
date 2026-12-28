import assert from 'node:assert/strict';
import test from 'node:test';

test('invoice PDF does not assume Uttar Pradesh as the place of supply when missing', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/utils/pdfGenerator.ts', import.meta.url), 'utf8');

  assert.ok(source.includes("doc.text(invoice.placeOfSupply || 'Not specified', 150, 42);"));
  assert.ok(!source.includes("invoice.placeOfSupply || '09-Uttar Pradesh'"));
});

test('invoice PDF chooses CGST/SGST or IGST from place of supply, including zero-rated invoices', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/utils/pdfGenerator.ts', import.meta.url), 'utf8');

  assert.ok(source.includes("if (invoice.placeOfSupply.startsWith('09-')) {"));
  assert.ok(!source.includes('if (invoice.totalCgst > 0 || invoice.totalSgst > 0) {'));
});
