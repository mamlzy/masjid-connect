import { ORPCError } from "@orpc/server";
import { pengguna, type Db, type Tx } from "@workspace/db";
import { and, count, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { SUMBER_DITOLAK, type SumberUsulan } from "../konfirmasi/target.ts";

/**
 * Antrean verifikasi Admin, generik per jenis Usulan. Halaman /admin hanya membaca
 * `ItemAntrean` (judul, rincian, tautan, pengusul, skor), jadi jenis Usulan baru cukup
 * menambah satu entri di `ANTREAN` tanpa mengubah halamannya.
 */

export const PengusulAntreanSchema = z.object({
  id: z.string(),
  namaTampilan: z.string(),
  /** Riwayat Usulan pengusul (semua jenis), untuk menilai seberapa bisa dipercaya. */
  terverifikasi: z.number().int(),
  ditolak: z.number().int(),
});
export type PengusulAntrean = z.infer<typeof PengusulAntreanSchema>;

export const ItemAntreanSchema = z.object({
  id: z.uuid(),
  judul: z.string(),
  /** Baris kedua di bawah judul (misal nama Tempat). */
  subjudul: z.string().nullable(),
  /** Konteks untuk memutuskan, ditampilkan apa adanya sebagai daftar label: nilai. */
  rincian: z.array(z.object({ label: z.string(), nilai: z.string() })),
  /** Halaman publik tempat data ini bisa dilihat (path web). */
  tautan: z.object({ label: z.string(), href: z.string() }).nullable(),
  pengusul: PengusulAntreanSchema.nullable(),
  /** Jumlah Konfirmasi; null untuk jenis yang tidak dikonfirmasi langsung (Pemateri). */
  konfirmasi: z.object({ benar: z.number().int(), tidakSesuai: z.number().int() }).nullable(),
  dibuatPada: z.iso.datetime({ offset: true }),
});
export type ItemAntrean = z.infer<typeof ItemAntreanSchema>;

export type Keputusan = "setujui" | "tolak";

export interface JenisAntrean {
  /** Nama jenis untuk tab, misal "Kajian". */
  label: string;
  /** Jumlah Usulan yang menunggu keputusan. */
  hitung(db: Db): Promise<number>;
  /** Usulan yang menunggu, terlama dulu. */
  daftar(db: Db, batas: number): Promise<ItemAntrean[]>;
  /**
   * Setujui (→ Terverifikasi) atau tolak (→ Ditolak) satu Usulan beserta efek ikutannya.
   * NOT_FOUND bila tidak ada, CONFLICT bila sudah bukan Usulan.
   */
  putuskan(tx: Tx, id: string, keputusan: Keputusan): Promise<void>;
}

/** Ringkasan pengusul untuk `ItemAntrean.pengusul`, per id. */
export async function muatPengusul(
  db: Db,
  ids: (string | null)[],
): Promise<Map<string, PengusulAntrean>> {
  const unik = [...new Set(ids.filter((id): id is string => id !== null))];
  const hasil = new Map<string, PengusulAntrean>();
  if (!unik.length) return hasil;
  for (const p of await db
    .select({ id: pengguna.id, namaTampilan: pengguna.namaTampilan })
    .from(pengguna)
    .where(inArray(pengguna.id, unik))) {
    hasil.set(p.id, { ...p, terverifikasi: 0, ditolak: 0 });
  }
  for (const t of SUMBER_DITOLAK) {
    const rows = await db
      .select({ id: t.pengusulId, status: t.status, n: count() })
      .from(t)
      .where(and(inArray(t.pengusulId, unik), inArray(t.status, ["terverifikasi", "ditolak"])))
      .groupBy(t.pengusulId, t.status);
    for (const r of rows) {
      const p = hasil.get(r.id!);
      if (!p) continue;
      if (r.status === "terverifikasi") p.terverifikasi += r.n;
      else p.ditolak += r.n;
    }
  }
  return hasil;
}

/**
 * Kunci satu baris Usulan untuk diputuskan Admin. Admin boleh memutuskan Usulan apa pun
 * (juga milik akun Ditahan), tetapi hanya yang masih berstatus Usulan.
 */
export async function kunciUsulan<T extends SumberUsulan>(
  tx: Tx,
  tabel: T,
  id: string,
): Promise<{ id: string; pengusulId: string | null }> {
  const [row] = await tx
    .select({ id: tabel.id, status: tabel.status, pengusulId: tabel.pengusulId })
    .from(tabel as SumberUsulan)
    .where(eq(tabel.id, id))
    .for("update");
  if (!row) throw new ORPCError("NOT_FOUND", { message: "Usulan tidak ditemukan" });
  if (row.status !== "usulan") {
    throw new ORPCError("CONFLICT", { message: "Usulan ini sudah diputuskan" });
  }
  return row;
}
