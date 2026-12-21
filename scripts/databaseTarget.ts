import type { PoolClient } from 'pg';

/**
 * Fail closed unless a destructive-capable database maintenance script is
 * explicitly pinned to the Neon branch it is intended to operate on.
 */
export function assertNeonBranchTarget(
  actualBranchId: unknown,
  expectedBranchId: string | undefined,
  operation: string,
): void {
  if (!expectedBranchId || !/^br-[a-z0-9-]{1,58}$/.test(expectedBranchId)) {
    throw new Error(
      `${operation} blocked: set KLICKKAR_EXPECTED_NEON_BRANCH_ID to the exact intended Neon branch ID.`,
    );
  }

  if (typeof actualBranchId !== 'string' || !/^br-[a-z0-9-]{1,58}$/.test(actualBranchId)) {
    throw new Error(
      `${operation} blocked: connected database did not provide a valid Neon branch identity.`,
    );
  }

  if (actualBranchId !== expectedBranchId) {
    throw new Error(
      `${operation} blocked: connected Neon branch does not match KLICKKAR_EXPECTED_NEON_BRANCH_ID.`,
    );
  }
}

export async function verifyNeonBranchTarget(
  client: Pick<PoolClient, 'query'>,
  operation: string,
): Promise<void> {
  const result = await client.query<{ branch_id: string | null }>(
    "SELECT current_setting('neon.branch_id', true) AS branch_id",
  );
  assertNeonBranchTarget(
    result.rows[0]?.branch_id,
    process.env.KLICKKAR_EXPECTED_NEON_BRANCH_ID,
    operation,
  );
}
