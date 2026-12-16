import { ORPCError } from "@orpc/server";
import { users, type Db, type Tx } from "@workspace/db";
import { and, count, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { REJECTED_SOURCES, type ProposalSource } from "../confirmation/target.ts";

/**
 * Antrean verifikasi Admin, generik per jenis Usulan. Halaman /admin hanya membaca
 * `ItemAntrean` (judul, rincian, tautan, pengusul, skor), jadi jenis Usulan baru cukup
 * menambah satu entri di `ANTREAN` tanpa mengubah halamannya.
 */

export const QueueProposerSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  /** Riwayat Usulan pengusul (semua jenis), untuk menilai seberapa bisa dipercaya. */
  verified: z.number().int(),
  rejected: z.number().int(),
});
export type QueueProposer = z.infer<typeof QueueProposerSchema>;

export const QueueItemSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  /** Baris kedua di bawah judul (misal nama Tempat). */
  subtitle: z.string().nullable(),
  /** Konteks untuk memutuskan, ditampilkan apa adanya sebagai daftar label: nilai. */
  details: z.array(z.object({ label: z.string(), value: z.string() })),
  /** Halaman publik tempat data ini bisa dilihat (path web). */
  link: z.object({ label: z.string(), href: z.string() }).nullable(),
  proposer: QueueProposerSchema.nullable(),
  /** Jumlah Konfirmasi; null untuk jenis yang tidak dikonfirmasi langsung (Pemateri). */
  confirmation: z.object({ correct: z.number().int(), incorrect: z.number().int() }).nullable(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type QueueItem = z.infer<typeof QueueItemSchema>;

export type Decision = "approve" | "reject";

export interface QueueKind {
  /** Nama jenis untuk tab, misal "Kajian". */
  label: string;
  /** Jumlah Usulan yang menunggu keputusan. */
  count(db: Db): Promise<number>;
  /** Usulan yang menunggu, terlama dulu. */
  list(db: Db, limit: number): Promise<QueueItem[]>;
  /**
   * Setujui (→ Terverifikasi) atau tolak (→ Ditolak) satu Usulan beserta efek ikutannya.
   * NOT_FOUND bila tidak ada, CONFLICT bila sudah bukan Usulan.
   */
  decide(tx: Tx, id: string, decision: Decision): Promise<void>;
}

/** Ringkasan pengusul untuk `ItemAntrean.pengusul`, per id. */
export async function loadProposers(
  db: Db,
  ids: (string | null)[],
): Promise<Map<string, QueueProposer>> {
  const unique = [...new Set(ids.filter((id): id is string => id !== null))];
  const result = new Map<string, QueueProposer>();
  if (!unique.length) return result;
  for (const p of await db
    .select({ id: users.id, displayName: users.displayName })
    .from(users)
    .where(inArray(users.id, unique))) {
    result.set(p.id, { ...p, verified: 0, rejected: 0 });
  }
  for (const t of REJECTED_SOURCES) {
    const rows = await db
      .select({ id: t.proposerId, status: t.status, n: count() })
      .from(t)
      .where(and(inArray(t.proposerId, unique), inArray(t.status, ["verified", "rejected"])))
      .groupBy(t.proposerId, t.status);
    for (const r of rows) {
      const p = result.get(r.id!);
      if (!p) continue;
      if (r.status === "verified") p.verified += r.n;
      else p.rejected += r.n;
    }
  }
  return result;
}

/**
 * Kunci satu baris Usulan untuk diputuskan Admin. Admin boleh memutuskan Usulan apa pun
 * (juga milik akun Ditahan), tetapi hanya yang masih berstatus Usulan.
 */
export async function proposalKey<T extends ProposalSource>(
  tx: Tx,
  table: T,
  id: string,
): Promise<{ id: string; proposerId: string | null }> {
  const [row] = await tx
    .select({ id: table.id, status: table.status, proposerId: table.proposerId })
    .from(table as ProposalSource)
    .where(eq(table.id, id))
    .for("update");
  if (!row) throw new ORPCError("NOT_FOUND", { message: "Usulan tidak ditemukan" });
  if (row.status !== "proposed") {
    throw new ORPCError("CONFLICT", { message: "Usulan ini sudah diputuskan" });
  }
  return row;
}
