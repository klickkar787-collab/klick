import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_CHAT_MESSAGE_LENGTH, validateChatRequest } from '../src/server/chatRequest.ts';

test('chat request rejects non-object and malformed payloads', () => {
  for (const body of [undefined, null, [], 'hello', 42, true]) {
    const result = validateChatRequest(body);
    assert.deepEqual(result, {
      ok: false,
      status: 400,
      error: 'A JSON object is required.',
    });
  }
});

test('chat request rejects missing, non-string, blank, and oversized messages', () => {
  for (const body of [
    {},
    { message: null },
    { message: 123 },
    { message: [] },
    { message: '' },
    { message: '   \n\t' },
    { message: 'x'.repeat(MAX_CHAT_MESSAGE_LENGTH + 1) },
  ]) {
    const result = validateChatRequest(body);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.status, 400);
      assert.equal(result.error, 'Message must contain 1 to 4000 characters.');
    }
  }
});

test('chat request accepts boundary-length messages and preserves message and history', () => {
  const message = ` ${'x'.repeat(3998)} `;
  const history = [{ role: 'user', text: 'earlier question' }];
  const result = validateChatRequest({ message, history });

  assert.deepEqual(result, { ok: true, message, history });
  assert.equal(validateChatRequest({ message: 'x'.repeat(MAX_CHAT_MESSAGE_LENGTH) }).ok, true);
});
