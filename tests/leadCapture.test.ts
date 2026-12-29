import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeCapturedLead } from '../src/server/leadCapture.ts';

test('lead capture rejects a phone number without verified customer details', () => {
  assert.equal(normalizeCapturedLead({ phone: '9876543210' }), null);
  assert.equal(normalizeCapturedLead({
    name: ' ',
    phone: '9876543210',
    serviceRequired: 'Fabrication',
    location: 'Noida',
    budget: '',
  }), null);
});

test('lead capture accepts complete details and normalizes the phone number', () => {
  assert.deepEqual(normalizeCapturedLead({
    name: ' Customer ',
    phone: '+91 98765-43210',
    serviceRequired: ' Fabrication ',
    location: ' Noida ',
    budget: ' ',
  }), {
    name: 'Customer',
    phone: '+919876543210',
    serviceRequired: 'Fabrication',
    location: 'Noida',
    budget: '',
  });
});

test('lead capture rejects invalid phone numbers and non-object values', () => {
  assert.equal(normalizeCapturedLead(null), null);
  assert.equal(normalizeCapturedLead('9876543210'), null);
  assert.equal(normalizeCapturedLead({
    name: 'Customer',
    phone: '12345',
    serviceRequired: 'Fabrication',
    location: 'Noida',
  }), null);
});

test('lead capture trims and bounds optional and descriptive fields', () => {
  const normalized = normalizeCapturedLead({
    name: `  ${'N'.repeat(130)}  `,
    phone: '+91 (98765) 43210',
    serviceRequired: ` ${'S'.repeat(230)} `,
    location: ` ${'L'.repeat(250)} `,
    budget: ` ${'B'.repeat(90)} `,
  });
  assert.deepEqual(normalized, {
    name: 'N'.repeat(120),
    phone: '+919876543210',
    serviceRequired: 'S'.repeat(220),
    location: 'L'.repeat(240),
    budget: 'B'.repeat(80),
  });
});

test('lead capture treats non-string optional budget as empty and requires descriptive strings', () => {
  assert.deepEqual(normalizeCapturedLead({
    name: 'Customer',
    phone: '9876543210',
    serviceRequired: 'Repair',
    location: 'Delhi',
    budget: 5000,
  }), {
    name: 'Customer',
    phone: '9876543210',
    serviceRequired: 'Repair',
    location: 'Delhi',
    budget: '',
  });
  assert.equal(normalizeCapturedLead({
    name: 'Customer',
    phone: '9876543210',
    serviceRequired: ['Repair'],
    location: 'Delhi',
  }), null);
});




test('public contact form applies the same field limits as server lead validation', async () => {
  const { readFile } = await import('node:fs/promises');
  const contactSection = await readFile(new URL('../src/components/public/ContactSection.tsx', import.meta.url), 'utf8');

  assert.match(contactSection, /placeholder="e\.g\. Sunil Narang"\s+maxLength=\{120\}/);
  assert.match(contactSection, /<textarea[\s\S]*?maxLength=\{2000\}/);
  assert.ok(contactSection.includes('if (submitting) return;'));
});

test('AI lead submission deduplication is scoped to a chat session, not permanently to a phone', async () => {
  const { readFile } = await import('node:fs/promises');
  const appContext = await readFile(new URL('../src/context/AppContext.tsx', import.meta.url), 'utf8');

  assert.ok(appContext.includes('const submissionKey = `${session.id}:${normalizedLeadPhone}`;'));
  assert.ok(appContext.includes('aiLeadSubmissionRef.current.has(submissionKey)'));
  assert.ok(appContext.includes('aiLeadSubmissionRef.current.add(submissionKey)'));
  assert.ok(appContext.includes('aiLeadSubmissionRef.current.delete(submissionKey)'));
  assert.ok(!appContext.includes('aiLeadSubmissionRef.current.has(normalizedLeadPhone)'));
});
