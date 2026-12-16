import { randomUUID } from "node:crypto";

import { ORPCError } from "@orpc/server";
import { speakerPhotos, speakers, users, type Db, type Tx } from "@workspace/db";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import type { PhotoStorage } from "../context.ts";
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
    .select({ id: speakers.id })
    .from(speakers)
    .where(and(eq(speakers.id, data.pemateriId), PEMATERI_TAMPIL));
  if (!p) throw new ORPCError("NOT_FOUND", { message: "Pemateri tidak ditemukan" });

  const id = randomUUID();
  const kunci = `pemateri/${data.pemateriId}/${id}.webp`;
  const baru = await db
    .insert(speakerPhotos)
    .values({
      id,
      speakerId: data.pemateriId,
      uploaderId: data.pengunggahId,
      storageKey: kunci,
      width: data.berkas.lebar,
      height: data.berkas.tinggi,
      sizeBytes: data.berkas.isi.length,
      createdAt: data.sekarang,
    })
    .onConflictDoNothing()
    .returning({ id: speakerPhotos.id });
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
    .selectDistinctOn([speakerPhotos.speakerId], {
      pemateriId: speakerPhotos.speakerId,
      kunci: speakerPhotos.storageKey,
    })
    .from(speakerPhotos)
    .where(and(inArray(speakerPhotos.speakerId, pemateriIds), eq(speakerPhotos.status, "approved")))
    .orderBy(speakerPhotos.speakerId, desc(speakerPhotos.decidedAt), desc(speakerPhotos.createdAt));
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
      id: speakerPhotos.id,
      kunci: speakerPhotos.storageKey,
      dibuatPada: speakerPhotos.createdAt,
      pemateriId: speakers.id,
      nama: speakers.name,
      gelar: speakers.honorific,
      pengunggahId: users.id,
      namaTampilan: users.displayName,
      ditahan: users.onHold,
    })
    .from(speakerPhotos)
    .innerJoin(speakers, eq(speakers.id, speakerPhotos.speakerId))
    .innerJoin(users, eq(users.id, speakerPhotos.uploaderId))
    .where(eq(speakerPhotos.status, "pending"))
    .orderBy(asc(speakerPhotos.createdAt), asc(speakerPhotos.id))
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
    .select({ status: speakerPhotos.status, kunci: speakerPhotos.storageKey })
    .from(speakerPhotos)
    .where(eq(speakerPhotos.id, id))
    .for("update");
  if (!foto) throw new ORPCError("NOT_FOUND", { message: "Foto tidak ditemukan" });
  if (foto.status !== "pending") {
    throw new ORPCError("CONFLICT", { message: "Foto ini sudah diputuskan" });
  }
  const status = keputusan === "setujui" ? "approved" : "rejected";
  await tx
    .update(speakerPhotos)
    .set({ status, decidedAt: sekarang })
    .where(eq(speakerPhotos.id, id));
  return { buang: status === "rejected" ? foto.kunci : null };
}
