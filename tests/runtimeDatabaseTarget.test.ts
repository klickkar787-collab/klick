import assert from 'node:assert/strict';
import test from 'node:test';
import type { Pool } from 'pg';
import { getRuntimeDatabaseTargetStatus } from '../src/server/runtimeDatabaseTarget.ts';

function fakePool(branchId: string | null) {
  const queries: string[] = [];
  return {
    queries,
    pool: {
      query: async (sql: string) => {
        queries.push(sql);
        return { rows: [{ branch_id: branchId }] };
      },
    } as unknown as Pick<Pool, 'query'>,
  };
}

test('runtime database target reports a match without exposing branch identifiers', async () => {
  const { pool, queries } = fakePool('br-falling-thunder-a14kjtu7');
  const result = await getRuntimeDatabaseTargetStatus(pool, 'br-falling-thunder-a14kjtu7');
  assert.deepEqual(result, { expectedBranchConfigured: true, connectedToExpectedBranch: true });
  assert.match(queries[0], /current_setting/);
  assert.equal(JSON.stringify(result).includes('br-falling-thunder-a14kjtu7'), false);
});

test('runtime database target fails closed when the expected branch is missing or malformed', async () => {
  for (const expected of [undefined, '', 'production', ' br-falling-thunder-a14kjtu7', 'br-falling-thunder-a14kjtu7 ']) {
    const { pool, queries } = fakePool('br-falling-thunder-a14kjtu7');
    assert.deepEqual(await getRuntimeDatabaseTargetStatus(pool, expected), {
      expectedBranchConfigured: false,
      connectedToExpectedBranch: false,
    });
    assert.equal(queries.length, 0, 'invalid expected branch must not query the runtime database');
  }
});

test('runtime database target fails closed on missing or mismatched Neon identity', async () => {
  for (const actual of [null, 'not-a-branch-id', 'br-other-branch']) {
    const { pool } = fakePool(actual);
    assert.deepEqual(await getRuntimeDatabaseTargetStatus(pool, 'br-falling-thunder-a14kjtu7'), {
      expectedBranchConfigured: true,
      connectedToExpectedBranch: false,
    });
  }
});
