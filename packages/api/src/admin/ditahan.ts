import { ORPCError } from "@orpc/server";
import { fotoJamaah, kajian, pemateri, pengguna, tempat, type Db } from "@workspace/db";
import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { SUMBER_DITOLAK, type Tx } from "../konfirmasi/target.ts";
import {
  bacaAmbang,
  evaluasiUlangSemua,
  jumlahDitolak,
  jumlahFotoDihapus,
} from "../konfirmasi/verifikasi.ts";

/** Berapa Usulan terbaru yang ditampilkan per akun Ditahan. */
const BATAS_USULAN_TERBARU = 5;

export const AkunDitahanSchema = z.object({
  id: z.string(),
  namaTampilan: z.string(),
  /** Admin sudah meninjau dan mempertahankan statusnya. */
  dipertahankan: z.boolean(),
  /** Usulan semua jenis milik akun ini, per status. */
  usulan: z.object({
    menunggu: z.number().int(),
    terverifikasi: z.number().int(),
    ditolak: z.number().int(),
  }),
  /** Foto Jamaah akun ini yang dihapus Admin, sepanjang masa. */
  fotoDihapus: z.number().int(),
  usulanTerbaru: z.array(
    z.object({
      jenis: z.enum(["kajian", "tempat", "pemateri"]),
      judul: z.string(),
      status: z.enum(["usulan", "terverifikasi", "ditolak", "berhenti"]),
    }),
  ),
});
export type AkunDitahan = z.infer<typeof AkunDitahanSchema>;

/** Akun Ditahan: yang belum ditinjau dulu, lalu menurut nama. */
export async function daftarAkunDitahan(db: Db): Promise<AkunDitahan[]> {
  const akun = await db
    .select({
      id: pengguna.id,
      namaTampilan: pengguna.namaTampilan,
      dipertahankan: pengguna.ditahanDipertahankan,
    })
    .from(pengguna)
    .where(eq(pengguna.ditahan, true))
    .orderBy(asc(pengguna.ditahanDipertahankan), asc(pengguna.namaTampilan), asc(pengguna.id));
  if (!akun.length) return [];
  const ids = akun.map((a) => a.id);

  const jumlah = new Map(ids.map((id) => [id, { menunggu: 0, terverifikasi: 0, ditolak: 0 }]));
  for (const t of SUMBER_DITOLAK) {
    const rows = await db
      .select({ id: t.pengusulId, status: t.status, n: count() })
      .from(t)
      .where(inArray(t.pengusulId, ids))
      .groupBy(t.pengusulId, t.status);
    for (const r of rows) {
      const j = jumlah.get(r.id!)!;
      if (r.status === "usulan") j.menunggu += r.n;
      else if (r.status === "terverifikasi") j.terverifikasi += r.n;
      else if (r.status === "ditolak") j.ditolak += r.n;
    }
  }

  const fotoDihapus = new Map(
    (
      await db
        .select({ id: fotoJamaah.pengunggahId, n: count() })
        .from(fotoJamaah)
        .where(and(inArray(fotoJamaah.pengunggahId, ids), eq(fotoJamaah.status, "dihapus")))
        .groupBy(fotoJamaah.pengunggahId)
    ).map((r) => [r.id, r.n]),
  );

  const terbaru = await Promise.all(
    akun.map(async (a) => {
      const sumber = await Promise.all([
        db
          .select({ judul: kajian.judul, status: kajian.status, dibuatPada: kajian.dibuatPada })
          .from(kajian)
          .where(eq(kajian.pengusulId, a.id))
          .orderBy(desc(kajian.dibuatPada))
          .limit(BATAS_USULAN_TERBARU)
          .then((r) => r.map((x) => ({ ...x, jenis: "kajian" as const }))),
        db
          .select({ judul: tempat.nama, status: tempat.status, dibuatPada: tempat.dibuatPada })
          .from(tempat)
          .where(eq(tempat.pengusulId, a.id))
          .orderBy(desc(tempat.dibuatPada))
          .limit(BATAS_USULAN_TERBARU)
          .then((r) => r.map((x) => ({ ...x, jenis: "tempat" as const }))),
        db
          .select({
            judul: pemateri.nama,
            status: pemateri.status,
            dibuatPada: pemateri.dibuatPada,
          })
          .from(pemateri)
          .where(eq(pemateri.pengusulId, a.id))
          .orderBy(desc(pemateri.dibuatPada))
          .limit(BATAS_USULAN_TERBARU)
          .then((r) => r.map((x) => ({ ...x, jenis: "pemateri" as const }))),
      ]);
      return sumber
        .flat()
        .toSorted((x, y) => y.dibuatPada.getTime() - x.dibuatPada.getTime())
        .slice(0, BATAS_USULAN_TERBARU)
        .map(({ jenis, judul, status }) => ({ jenis, judul, status }));
    }),
  );

  return akun.map((a, i) => ({
    ...a,
    usulan: jumlah.get(a.id)!,
    fotoDihapus: fotoDihapus.get(a.id) ?? 0,
    usulanTerbaru: terbaru[i]!,
  }));
}

async function kunciAkunDitahan(tx: Tx, penggunaId: string): Promise<void> {
  const [row] = await tx
    .select({ id: pengguna.id })
    .from(pengguna)
    .where(and(eq(pengguna.id, penggunaId), eq(pengguna.ditahan, true)))
    .for("update");
  if (!row) throw new ORPCError("NOT_FOUND", { message: "Akun Ditahan tidak ditemukan" });
}

/**
 * Pulihkan akun Ditahan: isian dan Konfirmasinya berlaku lagi. Usulan yang Ditolak dan
 * foto yang dihapus sampai saat ini tidak dihitung lagi untuk aturan Ditahan, jadi akun
 * baru Ditahan kembali setelah tiga Ditolak atau dua foto dihapus berikutnya.
 */
export async function pulihkanAkun(tx: Tx, penggunaId: string): Promise<void> {
  await kunciAkunDitahan(tx, penggunaId);
  await tx
    .update(pengguna)
    .set({
      ditahan: false,
      ditahanDipertahankan: false,
      ditolakSaatDipulihkan: await jumlahDitolak(tx, penggunaId),
      fotoDihapusSaatDipulihkan: await jumlahFotoDihapus(tx, penggunaId),
    })
    .where(eq(pengguna.id, penggunaId));
  // Konfirmasinya dihitung lagi, jadi Usulan yang kini memenuhi ambang langsung berpindah.
  await evaluasiUlangSemua(tx, await bacaAmbang(tx));
}

/** Pertahankan status Ditahan: akun tetap Ditahan dan ditandai sudah ditinjau. */
export async function pertahankanAkun(tx: Tx, penggunaId: string): Promise<void> {
  await kunciAkunDitahan(tx, penggunaId);
  await tx.update(pengguna).set({ ditahanDipertahankan: true }).where(eq(pengguna.id, penggunaId));
}
