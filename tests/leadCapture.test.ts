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
