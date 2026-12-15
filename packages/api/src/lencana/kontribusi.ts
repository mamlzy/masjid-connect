import {
  fotoJamaah,
  kajian,
  konfirmasi,
  lencana,
  pengguna,
  perubahan,
  tempat,
  usulanEdit,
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
  langkah_pertama: "kajian",
  penunjuk_jalan: "tempat",
  mata_jamaah: "konfirmasi",
  pencatat_majelis: "kajian",
  juru_foto: "foto",
  penjaga_kabar: "perubahan",
};

export const progresLencana = (jenis: JenisLencana, jumlah: JumlahKontribusi) =>
  jumlah[UKURAN[jenis]];

/** Tabel target Konfirmasi. Jenis target baru wajib ditambahkan di sini (typecheck). */
const TABEL_TARGET: Record<
  JenisTarget,
  typeof kajian | typeof tempat | typeof perubahan | typeof usulanEdit
> = {
  kajian,
  tempat,
  perubahan,
  usulan_edit: usulanEdit,
};

const subquery = (q: SQL | { getSQL(): SQL }) => sql<number>`(${q})`.mapWith(Number);

/** Jumlah kontribusi Terverifikasi untuk beberapa Pengguna sekaligus. */
export async function hitungKontribusi(
  db: Db | Tx,
  penggunaIds: string[],
): Promise<Map<string, JumlahKontribusi>> {
  if (!penggunaIds.length) return new Map();
  const terverifikasi = (t: typeof kajian | typeof tempat | typeof perubahan | typeof usulanEdit) =>
    subquery(
      db
        .select({ n: count() })
        .from(t)
        .where(and(eq(t.pengusulId, pengguna.id), eq(t.status, "terverifikasi"))),
    );
  const hasilAkhir = sql`CASE ${konfirmasi.nilai} WHEN 'benar' THEN 'terverifikasi' ELSE 'ditolak' END`;
  const sejalan = or(
    ...Object.entries(TABEL_TARGET).map(([jenis, t]) =>
      and(
        eq(konfirmasi.jenis, jenis as JenisTarget),
        exists(
          db
            .select({ x: sql`1` })
            .from(t)
            .where(and(eq(t.id, konfirmasi.targetId), sql`${t.status}::text = ${hasilAkhir}`)),
        ),
      ),
    ),
  );
  const rows = await db
    .select({
      id: pengguna.id,
      kajian: terverifikasi(kajian),
      tempat: terverifikasi(tempat),
      perubahan: terverifikasi(perubahan),
      usulanEdit: terverifikasi(usulanEdit),
      konfirmasi: subquery(
        db
          .select({ n: count() })
          .from(konfirmasi)
          .where(and(eq(konfirmasi.penggunaId, pengguna.id), sejalan)),
      ),
      foto: subquery(
        db
          .select({ n: count() })
          .from(fotoJamaah)
          .where(and(eq(fotoJamaah.pengunggahId, pengguna.id), eq(fotoJamaah.status, "tampil"))),
      ),
    })
    .from(pengguna)
    .where(inArray(pengguna.id, penggunaIds));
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
    LENCANA.filter((l) => progresLencana(l.jenis, j) >= l.ambang).map((l) => ({
      penggunaId,
      jenis: l.jenis,
      diraihPada: sekarang ?? sql`now()`,
    })),
  );
  if (baru.length) await tx.insert(lencana).values(baru).onConflictDoNothing();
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
    .select({ id: konfirmasi.penggunaId })
    .from(konfirmasi)
    .where(and(eq(konfirmasi.jenis, jenis), eq(konfirmasi.targetId, target.id)));
  await periksaLencana(tx, [target.pengusulId, ...pemberi.map((p) => p.id)]);
}

/** Lencana yang sudah diraih, per Pengguna. */
export async function muatLencana(
  db: Db | Tx,
  penggunaIds: string[],
): Promise<Map<string, Map<JenisLencana, Date>>> {
  const hasil = new Map(penggunaIds.map((id) => [id, new Map<JenisLencana, Date>()]));
  if (!penggunaIds.length) return hasil;
  const rows = await db.select().from(lencana).where(inArray(lencana.penggunaId, penggunaIds));
  for (const r of rows) hasil.get(r.penggunaId)?.set(r.jenis, r.diraihPada);
  return hasil;
}
