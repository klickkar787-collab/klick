import assert from 'node:assert/strict';
import test from 'node:test';
import { assertNeonBranchTarget } from '../scripts/databaseTarget.ts';

test('database maintenance requires an explicit expected Neon branch', () => {
  assert.throws(
    () => assertNeonBranchTarget('br-falling-thunder-a14kjtu7', undefined, 'Migration'),
    /set KLICKKAR_EXPECTED_NEON_BRANCH_ID/,
  );
});

test('database maintenance rejects a non-Neon or unidentified database', () => {
  assert.throws(
    () => assertNeonBranchTarget(null, 'br-falling-thunder-a14kjtu7', 'Admin bootstrap'),
    /did not provide a valid Neon branch identity/,
  );
});

test('database maintenance rejects a branch mismatch', () => {
  assert.throws(
    () => assertNeonBranchTarget('br-sweet-haze-a1xj5g1l', 'br-falling-thunder-a14kjtu7', 'Migration'),
    /does not match KLICKKAR_EXPECTED_NEON_BRANCH_ID/,
  );
});

test('database maintenance accepts only the explicitly selected branch', () => {
  assert.doesNotThrow(
    () => assertNeonBranchTarget('br-falling-thunder-a14kjtu7', 'br-falling-thunder-a14kjtu7', 'Migration'),
  );
});

test('malformed expected branch IDs are rejected', () => {
  assert.throws(
    () => assertNeonBranchTarget('br-falling-thunder-a14kjtu7', 'production', 'Migration'),
    /set KLICKKAR_EXPECTED_NEON_BRANCH_ID/,
  );
});
