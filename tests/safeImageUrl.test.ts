import assert from 'node:assert/strict';
import test from 'node:test';

import { getCredentialFreeHttpsImageUrl } from '../src/utils/safeImageUrl.ts';

test('accepts and normalizes a public HTTPS image URL', () => {
  assert.equal(
    getCredentialFreeHttpsImageUrl(' https://images.example.test/gallery/photo.jpg '),
    'https://images.example.test/gallery/photo.jpg',
  );
});

test('rejects non-HTTPS and executable URL schemes', () => {
  assert.equal(getCredentialFreeHttpsImageUrl('http://images.example.test/photo.jpg'), undefined);
  assert.equal(getCredentialFreeHttpsImageUrl('javascript:alert(1)'), undefined);
  assert.equal(getCredentialFreeHttpsImageUrl('data:image/png;base64,AAAA'), undefined);
  assert.equal(getCredentialFreeHttpsImageUrl('file:///tmp/photo.jpg'), undefined);
});

test('rejects image URLs containing embedded credentials', () => {
  assert.equal(getCredentialFreeHttpsImageUrl('https://user:secret@images.example.test/photo.jpg'), undefined);
  assert.equal(getCredentialFreeHttpsImageUrl('https://user@images.example.test/photo.jpg'), undefined);
});

test('rejects empty, malformed and hostless URLs', () => {
  assert.equal(getCredentialFreeHttpsImageUrl(''), undefined);
  assert.equal(getCredentialFreeHttpsImageUrl('   '), undefined);
  assert.equal(getCredentialFreeHttpsImageUrl('https://'), undefined);
  assert.equal(getCredentialFreeHttpsImageUrl('https://%/photo.jpg'), undefined);
});
