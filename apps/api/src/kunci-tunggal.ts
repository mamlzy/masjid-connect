import type { Db } from "@workspace/db";

type Pool = Db["$client"];

/** Advisory lock ids of the API's background jobs (any fixed bigint, unique per job). */
export const KUNCI = {
  penjadwalNotifikasi: 2_404_001,
  imporOsmBulanan: 2_404_002,
} as const;

export type HasilKunci<T> = { jalan: true; hasil: T } | { jalan: false };

/**
 * Runs `job` only if no other process holds the Postgres advisory lock `kunci`; otherwise
 * skips it. Coolify starts the new API container before stopping the old one, so for a
 * moment two processes run the background jobs; this keeps each job on one of them.
 * The lock lives on one pooled connection and is released when the job ends (or when
 * that connection dies).
 */
export async function denganKunciTunggal<T>(
  pool: Pool,
  kunci: number,
  job: () => Promise<T>,
): Promise<HasilKunci<T>> {
  const koneksi = await pool.connect();
  try {
    const { rows } = await koneksi.query<{ dapat: boolean }>(
      "select pg_try_advisory_lock($1) as dapat",
      [kunci],
    );
    if (!rows[0]?.dapat) return { jalan: false };
    try {
      return { jalan: true, hasil: await job() };
    } finally {
      await koneksi.query("select pg_advisory_unlock($1)", [kunci]);
    }
  } finally {
    koneksi.release();
  }
}
