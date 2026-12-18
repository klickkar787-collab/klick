import assert from 'node:assert/strict';
import test from 'node:test';
import { sanitizeLocalPreviewLeads } from '../src/utils/leadPreview.ts';
import { INITIAL_TELEGRAM_LEADS } from '../src/data/initialData.ts';

const preview = {
  id: 'lead-tg-demo-1',
  telegramChatId: '123456789',
  username: 'sample_user',
  name: 'Sample Buyer',
  phone: '+91 9876543210',
  serviceRequired: 'Residential property',
  location: 'Noida',
  budget: 'Price on Request',
  status: 'New',
  createdAt: '2026-12-18T10:00:00.000Z',
  chatHistory: [{ sender: 'user', message: 'Interested in the property.', timestamp: '10:00 AM' }],
};

test('local preview records are retained without Telegram identity fields', () => {
  const [lead] = sanitizeLocalPreviewLeads([preview]);
  assert.equal(lead.id, preview.id);
  assert.equal(lead.telegramChatId, '');
  assert.equal(lead.username, '');
  assert.equal(lead.chatHistory.length, 1);
});

test('database-backed and non-preview records are excluded from local preview storage', () => {
  assert.deepEqual(sanitizeLocalPreviewLeads([
    preview,
    { ...preview, id: 'db-lead-123' },
    null,
    'not-a-record',
  ]).map((lead) => lead.id), [preview.id]);
});

test('malformed preview records are excluded instead of reaching the admin UI', () => {
  assert.deepEqual(sanitizeLocalPreviewLeads([
    { ...preview, chatHistory: 'not-an-array' },
    { ...preview, chatHistory: [{ sender: 'unknown', message: 'bad', timestamp: 'now' }] },
    { ...preview, status: 'Unknown' },
    { ...preview, name: 42 },
  ]), []);
});

test('oversized preview conversations are excluded', () => {
  assert.deepEqual(sanitizeLocalPreviewLeads([
    { ...preview, chatHistory: Array.from({ length: 101 }, () => preview.chatHistory[0]) },
  ]), []);
});


test('seeded demo leads are safe to restore as local previews', () => {
  const restored = sanitizeLocalPreviewLeads(INITIAL_TELEGRAM_LEADS);
  assert.equal(restored.length, INITIAL_TELEGRAM_LEADS.length);
  assert.ok(restored.every((lead) => lead.telegramChatId === '' && lead.username === ''));
});
