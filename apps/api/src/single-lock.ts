import type { Db } from "@workspace/db";

type Pool = Db["$client"];

/** Advisory lock ids of the API's background jobs (any fixed bigint, unique per job). */
export const LOCK_KEY = {
  notificationScheduler: 2_404_001,
  osmMonthlyImport: 2_404_002,
} as const;

export type LockResult<T> = { ran: true; result: T } | { ran: false };

/**
 * Runs `job` only if no other process holds the Postgres advisory lock `kunci`; otherwise
 * skips it. Coolify starts the new API container before stopping the old one, so for a
 * moment two processes run the background jobs; this keeps each job on one of them.
 * The lock lives on one pooled connection and is released when the job ends (or when
 * that connection dies).
 */
export async function withSingleLock<T>(
  pool: Pool,
  key: number,
  job: () => Promise<T>,
): Promise<LockResult<T>> {
  const connection = await pool.connect();
  try {
    const { rows } = await connection.query<{ acquired: boolean }>(
      "select pg_try_advisory_lock($1) as acquired",
      [key],
    );
    if (!rows[0]?.acquired) return { ran: false };
    try {
      return { ran: true, result: await job() };
    } finally {
      await connection.query("select pg_advisory_unlock($1)", [key]);
    }
  } finally {
    connection.release();
  }
}
