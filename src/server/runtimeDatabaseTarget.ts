import type { Pool } from 'pg';

const NEON_BRANCH_ID = /^br-[a-z0-9-]{1,58}$/;

export type RuntimeDatabaseTargetStatus = {
  expectedBranchConfigured: boolean;
  connectedToExpectedBranch: boolean;
};

/** Reports only whether the runtime DB matches the explicitly configured Neon branch. */
export async function getRuntimeDatabaseTargetStatus(
  pool: Pick<Pool, 'query'>,
  expectedBranchId: string | undefined,
): Promise<RuntimeDatabaseTargetStatus> {
  const expectedBranchConfigured = typeof expectedBranchId === 'string'
    && NEON_BRANCH_ID.test(expectedBranchId);
  // Do not query an unknown runtime target when the expected branch is absent or malformed.
  if (!expectedBranchConfigured) {
    return { expectedBranchConfigured: false, connectedToExpectedBranch: false };
  }

  const result = await pool.query<{ branch_id: string | null }>(
    "SELECT current_setting('neon.branch_id', true) AS branch_id",
  );
  const actualBranchId = result.rows[0]?.branch_id;
  const connectedToExpectedBranch = typeof actualBranchId === 'string'
    && NEON_BRANCH_ID.test(actualBranchId)
    && actualBranchId === expectedBranchId;

  return { expectedBranchConfigured: true, connectedToExpectedBranch };
}
