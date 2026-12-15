import { randomUUID } from "node:crypto";

import { ORPCError } from "@orpc/server";
import { fotoPemateri, pemateri, pengguna, type Db } from "@workspace/db";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";

import type { PhotoStorage } from "../context.ts";
import type { Tx } from "../konfirmasi/target.ts";
import { PEMATERI_TAMPIL } from "../tampil.ts";
import type { BerkasFoto } from "./router.ts";

/** Foto Pemateri yang menunggu persetujuan Admin. */
export const FotoPemateriMenungguSchema = z.object({
  id: z.uuid(),
  url: z.string(),
  pemateri: z.object({
    id: z.uuid(),
    nama: z.string(),
    gelar: z.string().nullable(),
    /** Foto yang tampil sekarang (akan diganti bila usulan ini disetujui). */
    fotoSekarang: z.string().nullable(),
  }),
  pengunggah: z.object({ id: z.string(), namaTampilan: z.string(), ditahan: z.boolean() }),
  dibuatPada: z.iso.datetime({ offset: true }),
});
export type FotoPemateriMenunggu = z.infer<typeof FotoPemateriMenungguSchema>;

/**
 * Simpan usulan foto untuk Pemateri yang tampil. Satu usulan menunggu per Pengguna per
 * Pemateri, supaya antrean Admin tidak dibanjiri.
 */
export async function usulkanFotoPemateri(
  db: Db,
  storage: PhotoStorage,
  data: { pemateriId: string; pengunggahId: string; berkas: BerkasFoto; sekarang: Date },
): Promise<{ id: string }> {
  const [p] = await db
    .select({ id: pemateri.id })
    .from(pemateri)
    .where(and(eq(pemateri.id, data.pemateriId), isNull(pemateri.digabungKe), PEMATERI_TAMPIL));
  if (!p) throw new ORPCError("NOT_FOUND", { message: "Pemateri tidak ditemukan" });

  const id = randomUUID();
  const kunci = `pemateri/${data.pemateriId}/${id}.webp`;
  const baru = await db
    .insert(fotoPemateri)
    .values({
      id,
      pemateriId: data.pemateriId,
      pengunggahId: data.pengunggahId,
      kunci,
      lebar: data.berkas.lebar,
      tinggi: data.berkas.tinggi,
      ukuran: data.berkas.isi.length,
      dibuatPada: data.sekarang,
    })
    .onConflictDoNothing()
    .returning({ id: fotoPemateri.id });
  if (!baru.length) {
    throw new ORPCError("CONFLICT", {
      message: "Fotomu untuk Pemateri ini masih menunggu persetujuan Admin",
    });
  }
  await storage.put(kunci, data.berkas.isi, "image/webp");
  return { id };
}

/** URL foto yang tampil per Pemateri: yang terakhir disetujui Admin. */
export async function fotoTampil(
  db: Db | Tx,
  storage: PhotoStorage,
  pemateriIds: string[],
): Promise<Map<string, string>> {
  if (!pemateriIds.length) return new Map();
  const rows = await db
    .selectDistinctOn([fotoPemateri.pemateriId], {
      pemateriId: fotoPemateri.pemateriId,
      kunci: fotoPemateri.kunci,
    })
    .from(fotoPemateri)
    .where(and(inArray(fotoPemateri.pemateriId, pemateriIds), eq(fotoPemateri.status, "disetujui")))
    .orderBy(
      fotoPemateri.pemateriId,
      desc(fotoPemateri.diputuskanPada),
      desc(fotoPemateri.dibuatPada),
    );
  return new Map(rows.map((r) => [r.pemateriId, storage.publicUrl(r.kunci)]));
}

/** Antrean foto Pemateri, terlama dulu. */
export async function daftarFotoPemateri(
  db: Db,
  storage: PhotoStorage,
  batas: number,
): Promise<FotoPemateriMenunggu[]> {
  const rows = await db
    .select({
      id: fotoPemateri.id,
      kunci: fotoPemateri.kunci,
      dibuatPada: fotoPemateri.dibuatPada,
      pemateriId: pemateri.id,
      nama: pemateri.nama,
      gelar: pemateri.gelar,
      pengunggahId: pengguna.id,
      namaTampilan: pengguna.namaTampilan,
      ditahan: pengguna.ditahan,
    })
    .from(fotoPemateri)
    .innerJoin(pemateri, eq(pemateri.id, fotoPemateri.pemateriId))
    .innerJoin(pengguna, eq(pengguna.id, fotoPemateri.pengunggahId))
    .where(eq(fotoPemateri.status, "menunggu"))
    .orderBy(asc(fotoPemateri.dibuatPada), asc(fotoPemateri.id))
    .limit(batas);
  const sekarang = await fotoTampil(
    db,
    storage,
    rows.map((r) => r.pemateriId),
  );
  return rows.map((r) => ({
    id: r.id,
    url: storage.publicUrl(r.kunci),
    pemateri: {
      id: r.pemateriId,
      nama: r.nama,
      gelar: r.gelar,
      fotoSekarang: sekarang.get(r.pemateriId) ?? null,
    },
    pengunggah: { id: r.pengunggahId, namaTampilan: r.namaTampilan, ditahan: r.ditahan },
    dibuatPada: r.dibuatPada.toISOString(),
  }));
}

/**
 * Setujui (langsung tampil, menggantikan foto sebelumnya) atau tolak foto Pemateri.
 * Mengembalikan kunci berkas yang perlu dibuang pemanggil setelah transaksi, bila ditolak.
 */
export async function putuskanFotoPemateri(
  tx: Tx,
  id: string,
  keputusan: "setujui" | "tolak",
  sekarang: Date,
): Promise<{ buang: string | null }> {
  const [foto] = await tx
    .select({ status: fotoPemateri.status, kunci: fotoPemateri.kunci })
    .from(fotoPemateri)
    .where(eq(fotoPemateri.id, id))
    .for("update");
  if (!foto) throw new ORPCError("NOT_FOUND", { message: "Foto tidak ditemukan" });
  if (foto.status !== "menunggu") {
    throw new ORPCError("CONFLICT", { message: "Foto ini sudah diputuskan" });
  }
  const status = keputusan === "setujui" ? "disetujui" : "ditolak";
  await tx
    .update(fotoPemateri)
    .set({ status, diputuskanPada: sekarang })
    .where(eq(fotoPemateri.id, id));
  return { buang: status === "ditolak" ? foto.kunci : null };
}
