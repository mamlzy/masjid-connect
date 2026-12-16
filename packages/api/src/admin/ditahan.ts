import { ORPCError } from "@orpc/server";
import {
  communityPhotos,
  lectures,
  speakers,
  users,
  places,
  type Db,
  type Tx,
} from "@workspace/db";
import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { SUMBER_DITOLAK } from "../konfirmasi/target.ts";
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
      status: z.enum(["proposed", "verified", "rejected", "discontinued"]),
    }),
  ),
});
export type AkunDitahan = z.infer<typeof AkunDitahanSchema>;

/** Akun Ditahan: yang belum ditinjau dulu, lalu menurut nama. */
export async function daftarAkunDitahan(db: Db): Promise<AkunDitahan[]> {
  const akun = await db
    .select({
      id: users.id,
      namaTampilan: users.displayName,
      dipertahankan: users.holdUpheld,
    })
    .from(users)
    .where(eq(users.onHold, true))
    .orderBy(asc(users.holdUpheld), asc(users.displayName), asc(users.id));
  if (!akun.length) return [];
  const ids = akun.map((a) => a.id);

  const jumlah = new Map(ids.map((id) => [id, { menunggu: 0, terverifikasi: 0, ditolak: 0 }]));
  for (const t of SUMBER_DITOLAK) {
    const rows = await db
      .select({ id: t.proposerId, status: t.status, n: count() })
      .from(t)
      .where(inArray(t.proposerId, ids))
      .groupBy(t.proposerId, t.status);
    for (const r of rows) {
      const j = jumlah.get(r.id!)!;
      if (r.status === "proposed") j.menunggu += r.n;
      else if (r.status === "verified") j.terverifikasi += r.n;
      else if (r.status === "rejected") j.ditolak += r.n;
    }
  }

  const fotoDihapus = new Map(
    (
      await db
        .select({ id: communityPhotos.uploaderId, n: count() })
        .from(communityPhotos)
        .where(and(inArray(communityPhotos.uploaderId, ids), eq(communityPhotos.status, "removed")))
        .groupBy(communityPhotos.uploaderId)
    ).map((r) => [r.id, r.n]),
  );

  const terbaru = await Promise.all(
    akun.map(async (a) => {
      const sumber = await Promise.all([
        db
          .select({
            judul: lectures.title,
            status: lectures.status,
            dibuatPada: lectures.createdAt,
          })
          .from(lectures)
          .where(eq(lectures.proposerId, a.id))
          .orderBy(desc(lectures.createdAt))
          .limit(BATAS_USULAN_TERBARU)
          .then((r) => r.map((x) => ({ ...x, jenis: "kajian" as const }))),
        db
          .select({ judul: places.name, status: places.status, dibuatPada: places.createdAt })
          .from(places)
          .where(eq(places.proposerId, a.id))
          .orderBy(desc(places.createdAt))
          .limit(BATAS_USULAN_TERBARU)
          .then((r) => r.map((x) => ({ ...x, jenis: "tempat" as const }))),
        db
          .select({
            judul: speakers.name,
            status: speakers.status,
            dibuatPada: speakers.createdAt,
          })
          .from(speakers)
          .where(eq(speakers.proposerId, a.id))
          .orderBy(desc(speakers.createdAt))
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
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, penggunaId), eq(users.onHold, true)))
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
    .update(users)
    .set({
      onHold: false,
      holdUpheld: false,
      rejectedCountAtRestore: await jumlahDitolak(tx, penggunaId),
      removedPhotoCountAtRestore: await jumlahFotoDihapus(tx, penggunaId),
    })
    .where(eq(users.id, penggunaId));
  // Konfirmasinya dihitung lagi, jadi Usulan yang kini memenuhi ambang langsung berpindah.
  await evaluasiUlangSemua(tx, await bacaAmbang(tx));
}

/** Pertahankan status Ditahan: akun tetap Ditahan dan ditandai sudah ditinjau. */
export async function pertahankanAkun(tx: Tx, penggunaId: string): Promise<void> {
  await kunciAkunDitahan(tx, penggunaId);
  await tx.update(users).set({ holdUpheld: true }).where(eq(users.id, penggunaId));
}
