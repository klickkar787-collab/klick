import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

test('property detail and enquiry dialogs expose accessible descriptions', async () => {
  const source = await readFile(new URL('../src/components/public/PropertyPage.tsx', import.meta.url), 'utf8');

  assert.match(source, /aria-labelledby="property-details-title" aria-describedby="property-details-description"/);
  assert.match(source, /id="property-details-description"/);
  assert.match(source, /aria-labelledby="property-enquiry-title" aria-describedby="property-enquiry-description"/);
  assert.match(source, /id="property-enquiry-description"/);
});

test('successful property enquiry is announced as a polite status update', async () => {
  const source = await readFile(new URL('../src/components/public/PropertyPage.tsx', import.meta.url), 'utf8');

  assert.match(source, /role="status" aria-live="polite"/);
  assert.match(source, /KlickKar team ise Admin enquiry panel mein review kar sakti hai\./);
});

test('property enquiry dialog keeps its accessible description present in success state', async () => {
  const source = await readFile(new URL('../src/components/public/PropertyPage.tsx', import.meta.url), 'utf8');

  const dialog = source.indexOf('aria-labelledby="property-enquiry-title"');
  const description = source.indexOf('<p id="property-enquiry-description"');
  const successState = source.indexOf('{success ?');
  assert.ok(dialog >= 0 && description > dialog && successState > description);
});
