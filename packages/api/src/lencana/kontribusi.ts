import {
  communityPhotos,
  lectures,
  confirmations,
  badges,
  users,
  exceptions,
  places,
  editProposals,
  type Db,
  type Tx,
} from "@workspace/db";
import { LENCANA, type JenisLencana } from "@workspace/db/lencana";
import { and, count, eq, exists, inArray, or, sql, type SQL } from "drizzle-orm";

import type { JenisTarget } from "../konfirmasi/target.ts";

/** Jumlah kontribusi Terverifikasi satu Pengguna. Usulan dan Ditolak tidak dihitung. */
export interface JumlahKontribusi {
  /** Kajian usulannya yang Terverifikasi. */
  kajian: number;
  /** Tempat baru usulannya yang Terverifikasi. */
  tempat: number;
  /** Perubahan catatannya yang Terverifikasi. */
  perubahan: number;
  /** Usulan Edit-nya yang Terverifikasi. */
  usulanEdit: number;
  /** Konfirmasi yang sejalan dengan hasil akhir (benar → Terverifikasi, tidak sesuai → Ditolak). */
  konfirmasi: number;
  /** Foto Jamaah yang tidak dihapus. */
  foto: number;
}

/** Jumlah mana yang menjadi syarat tiap Lencana. */
const UKURAN: Record<JenisLencana, keyof JumlahKontribusi> = {
  first_step: "kajian",
  pathfinder: "tempat",
  watchful_eye: "konfirmasi",
  scribe: "kajian",
  photographer: "foto",
  news_keeper: "perubahan",
};

export const progresLencana = (jenis: JenisLencana, jumlah: JumlahKontribusi) =>
  jumlah[UKURAN[jenis]];

/** Tabel target Konfirmasi. Jenis target baru wajib ditambahkan di sini (typecheck). */
const TABEL_TARGET: Record<
  JenisTarget,
  typeof lectures | typeof places | typeof exceptions | typeof editProposals
> = {
  lecture: lectures,
  place: places,
  exception: exceptions,
  edit_proposal: editProposals,
};

const subquery = (q: SQL | { getSQL(): SQL }) => sql<number>`(${q})`.mapWith(Number);

/** Jumlah kontribusi Terverifikasi untuk beberapa Pengguna sekaligus. */
export async function hitungKontribusi(
  db: Db | Tx,
  penggunaIds: string[],
): Promise<Map<string, JumlahKontribusi>> {
  if (!penggunaIds.length) return new Map();
  const terverifikasi = (
    t: typeof lectures | typeof places | typeof exceptions | typeof editProposals,
  ) =>
    subquery(
      db
        .select({ n: count() })
        .from(t)
        .where(and(eq(t.proposerId, users.id), eq(t.status, "verified"))),
    );
  const hasilAkhir = sql`CASE ${confirmations.verdict} WHEN 'correct' THEN 'verified' ELSE 'rejected' END`;
  const sejalan = or(
    ...Object.entries(TABEL_TARGET).map(([jenis, t]) =>
      and(
        eq(confirmations.targetKind, jenis as JenisTarget),
        exists(
          db
            .select({ x: sql`1` })
            .from(t)
            .where(and(eq(t.id, confirmations.targetId), sql`${t.status}::text = ${hasilAkhir}`)),
        ),
      ),
    ),
  );
  const rows = await db
    .select({
      id: users.id,
      kajian: terverifikasi(lectures),
      tempat: terverifikasi(places),
      perubahan: terverifikasi(exceptions),
      usulanEdit: terverifikasi(editProposals),
      konfirmasi: subquery(
        db
          .select({ n: count() })
          .from(confirmations)
          .where(and(eq(confirmations.userId, users.id), sejalan)),
      ),
      foto: subquery(
        db
          .select({ n: count() })
          .from(communityPhotos)
          .where(
            and(eq(communityPhotos.uploaderId, users.id), eq(communityPhotos.status, "visible")),
          ),
      ),
    })
    .from(users)
    .where(inArray(users.id, penggunaIds));
  return new Map(rows.map(({ id, ...jumlah }) => [id, jumlah]));
}

/**
 * Berikan Lencana yang syaratnya kini terpenuhi kepada Pengguna ini. Lencana yang sudah
 * diraih tidak berubah dan tidak pernah dicabut. Dipanggil di dalam transaksi setiap
 * peristiwa yang bisa menambah kontribusi Terverifikasi: perpindahan status Usulan
 * (`ubahStatus`), Konfirmasi, dan unggah Foto Jamaah.
 *
 * `sekarang` dari jam konteks bila prosedurnya punya; jalur `ubahStatus` tidak membawa
 * jam, jadi memakai waktu transaksi Postgres (hanya untuk tampilan "diraih pada").
 */
export async function periksaLencana(
  tx: Tx,
  penggunaIds: (string | null)[],
  sekarang?: Date,
): Promise<void> {
  const ids = [...new Set(penggunaIds.filter((id): id is string => id !== null))];
  const jumlah = await hitungKontribusi(tx, ids);
  const baru = [...jumlah].flatMap(([penggunaId, j]) =>
    LENCANA.filter((l) => progresLencana(l.kind, j) >= l.ambang).map((l) => ({
      userId: penggunaId,
      kind: l.kind,
      earnedAt: sekarang ?? sql`now()`,
    })),
  );
  if (baru.length) await tx.insert(badges).values(baru).onConflictDoNothing();
}

/**
 * Setelah sebuah Usulan Terverifikasi atau Ditolak: periksa pengusulnya dan semua
 * Pengguna yang sudah memberi Konfirmasi (Mata Jamaah).
 */
export async function periksaLencanaTarget(
  tx: Tx,
  jenis: JenisTarget,
  target: { id: string; pengusulId: string | null },
): Promise<void> {
  const pemberi = await tx
    .select({ id: confirmations.userId })
    .from(confirmations)
    .where(and(eq(confirmations.targetKind, jenis), eq(confirmations.targetId, target.id)));
  await periksaLencana(tx, [target.pengusulId, ...pemberi.map((p) => p.id)]);
}

/** Lencana yang sudah diraih, per Pengguna. */
export async function muatLencana(
  db: Db | Tx,
  penggunaIds: string[],
): Promise<Map<string, Map<JenisLencana, Date>>> {
  const hasil = new Map(penggunaIds.map((id) => [id, new Map<JenisLencana, Date>()]));
  if (!penggunaIds.length) return hasil;
  const rows = await db.select().from(badges).where(inArray(badges.userId, penggunaIds));
  for (const r of rows) hasil.get(r.userId)?.set(r.kind, r.earnedAt);
  return hasil;
}
