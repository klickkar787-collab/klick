import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

test('AI Support floats above the bottom-right WhatsApp widget', async () => {
 const source = await readFile(new URL('../src/components/common/AIChatbotWidget.tsx', import.meta.url), 'utf8');
 assert.match(source, /fixed bottom-24 right-6 left-auto/);
 assert.doesNotMatch(source, /fixed bottom-6 left-6/);
});
