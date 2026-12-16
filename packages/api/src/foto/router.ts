import { randomUUID } from "node:crypto";

import { ORPCError } from "@orpc/server";
import {
  reportReason,
  communityPhotos,
  lectures,
  reports,
  users,
  places,
  type Db,
} from "@workspace/db";
import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import type { PhotoStorage } from "../context.ts";
import { periksaLencana } from "../lencana/kontribusi.ts";
import { butuhLogin, publik } from "../procedures.ts";
import { FOTO_JAMAAH_TAMPIL, KAJIAN_TAMPIL, TEMPAT_TAMPIL } from "../tampil.ts";
import { FotoArsipSchema, muatFotoArsip } from "./arsip.ts";
import { hitungJatahFoto, pakaiJatahFoto } from "./batas.ts";
import { usulkanFotoPemateri } from "./pemateri.ts";
import { bersihkanWebp } from "./webp.ts";

/** Batas ukuran berkas. Klien menargetkan ±300 KB; ini batas longgar untuk server. */
export const BATAS_UKURAN_FOTO = 1_000_000;
/** Klien mengecilkan sisi terpanjang ke ±1600 px. */
export const BATAS_SISI_FOTO = 2000;

export const FotoJamaahSchema = z.object({
  id: z.uuid(),
  url: z.string(),
  lebar: z.number().int(),
  tinggi: z.number().int(),
  kajian: z.object({ id: z.uuid(), judul: z.string() }).nullable(),
  pengunggah: z.object({ id: z.string(), namaTampilan: z.string() }),
  dibuatPada: z.iso.datetime({ offset: true }),
  /** Pengguna yang melihat sudah melaporkan foto ini (selalu false untuk anonim). */
  dilaporkanSaya: z.boolean(),
});
export type FotoJamaah = z.infer<typeof FotoJamaahSchema>;

export interface BerkasFoto {
  lebar: number;
  tinggi: number;
  /** Isi WebP yang sudah dibersihkan dari EXIF/XMP. */
  isi: Uint8Array;
}

/**
 * Periksa berkas unggahan: ukuran, benar-benar WebP (bukan sekadar mime dari klien), dan
 * sisi terpanjang. EXIF/XMP yang tersisa dibuang.
 */
export async function bacaBerkasFoto(berkas: File): Promise<BerkasFoto> {
  if (berkas.size > BATAS_UKURAN_FOTO) {
    throw new ORPCError("BAD_REQUEST", { message: "Foto terlalu besar. Ukuran maksimal 1 MB." });
  }
  const info = bersihkanWebp(new Uint8Array(await berkas.arrayBuffer()));
  if (!info) throw new ORPCError("BAD_REQUEST", { message: "Foto harus berformat WebP" });
  if (Math.max(info.lebar, info.tinggi) > BATAS_SISI_FOTO) {
    throw new ORPCError("BAD_REQUEST", {
      message: `Foto terlalu besar. Sisi terpanjang maksimal ${BATAS_SISI_FOTO} px.`,
    });
  }
  return info;
}

async function pastikanTempatTampil(db: Db, tempatId: string): Promise<void> {
  const [row] = await db
    .select({ id: places.id })
    .from(places)
    .where(and(eq(places.id, tempatId), TEMPAT_TAMPIL));
  if (!row) throw new ORPCError("NOT_FOUND", { message: "Tempat tidak ditemukan" });
}

/**
 * Foto Jamaah, terbaru dulu. `where` menyaring (Tempat, id); jalur baca publik wajib
 * menyertakan FOTO_JAMAAH_TAMPIL.
 */
async function muatFotoJamaah(
  db: Db,
  storage: PhotoStorage,
  where: SQL,
  penggunaId: string | null,
): Promise<FotoJamaah[]> {
  const dilaporkanSaya = penggunaId
    ? sql<boolean>`EXISTS (SELECT 1 FROM ${reports} WHERE ${reports.photoId} = ${communityPhotos.id} AND ${reports.reporterId} = ${penggunaId})`
    : sql<boolean>`false`;
  const rows = await db
    .select({
      id: communityPhotos.id,
      kunci: communityPhotos.storageKey,
      lebar: communityPhotos.width,
      tinggi: communityPhotos.height,
      dibuatPada: communityPhotos.createdAt,
      pengunggahId: users.id,
      namaTampilan: users.displayName,
      kajianId: lectures.id,
      kajianJudul: lectures.title,
      dilaporkanSaya,
    })
    .from(communityPhotos)
    .innerJoin(users, eq(users.id, communityPhotos.uploaderId))
    // Kajian yang tidak lagi tampil (Ditolak, Berhenti) tidak disebut.
    .leftJoin(lectures, and(eq(lectures.id, communityPhotos.lectureId), KAJIAN_TAMPIL))
    .where(where)
    .orderBy(desc(communityPhotos.createdAt), desc(communityPhotos.id));
  return rows.map((r) => ({
    id: r.id,
    url: storage.publicUrl(r.kunci),
    lebar: r.lebar,
    tinggi: r.tinggi,
    kajian: r.kajianId ? { id: r.kajianId, judul: r.kajianJudul! } : null,
    pengunggah: { id: r.pengunggahId, namaTampilan: r.namaTampilan },
    dibuatPada: r.dibuatPada.toISOString(),
    dilaporkanSaya: r.dilaporkanSaya,
  }));
}

async function pastikanKajianDiTempat(db: Db, kajianId: string, tempatId: string) {
  const [row] = await db
    .select({ id: lectures.id })
    .from(lectures)
    .where(and(eq(lectures.id, kajianId), eq(lectures.placeId, tempatId), KAJIAN_TAMPIL));
  if (!row) throw new ORPCError("BAD_REQUEST", { message: "Kajian ini tidak ada di Tempat ini" });
}

/** Unggah Foto Jamaah untuk sebuah Tempat. */
const unggah = butuhLogin
  .input(
    z.object({
      tempatId: z.uuid(),
      /** Kajian di Tempat ini yang tampak di foto (opsional). */
      kajianId: z.uuid().optional(),
      berkas: z.file(),
    }),
  )
  .output(FotoJamaahSchema)
  .handler(async ({ input, context }) => {
    const { db, clock, photoStorage } = context;
    await pastikanTempatTampil(db, input.tempatId);
    if (input.kajianId) await pastikanKajianDiTempat(db, input.kajianId, input.tempatId);
    const info = await bacaBerkasFoto(input.berkas);

    const id = randomUUID();
    const kunci = `jamaah/${input.tempatId}/${id}.webp`;
    const sekarang = clock.now();
    await db.transaction(async (tx) => {
      await pakaiJatahFoto(tx, context.pengguna.id, sekarang);
      await tx.insert(communityPhotos).values({
        id,
        placeId: input.tempatId,
        lectureId: input.kajianId,
        uploaderId: context.pengguna.id,
        storageKey: kunci,
        width: info.lebar,
        height: info.tinggi,
        sizeBytes: info.isi.length,
        createdAt: sekarang,
      });
      await periksaLencana(tx, [context.pengguna.id], sekarang);
      await photoStorage.put(kunci, info.isi, "image/webp");
    });
    const [foto] = await muatFotoJamaah(
      db,
      photoStorage,
      eq(communityPhotos.id, id),
      context.pengguna.id,
    );
    return foto!;
  });

/** Foto sebuah Tempat untuk tab Foto Jamaah dan Foto Arsip. */
const tempatFoto = publik
  .input(z.object({ tempatId: z.uuid() }))
  .output(z.object({ jamaah: z.array(FotoJamaahSchema), arsip: z.array(FotoArsipSchema) }))
  .handler(async ({ input, context }) => {
    await pastikanTempatTampil(context.db, input.tempatId);
    return {
      jamaah: await muatFotoJamaah(
        context.db,
        context.photoStorage,
        and(eq(communityPhotos.placeId, input.tempatId), FOTO_JAMAAH_TAMPIL)!,
        context.pengguna?.id ?? null,
      ),
      arsip: await muatFotoArsip(context.db, input.tempatId),
    };
  });

/** Jatah unggah hari ini, untuk memberi tahu Pengguna sebelum ditolak. */
const jatah = butuhLogin
  .output(
    z.object({
      batas: z.number().int(),
      terpakai: z.number().int(),
      sisa: z.number().int(),
    }),
  )
  .handler(({ context }) => hitungJatahFoto(context.db, context.pengguna.id, context.clock.now()));

/** Laporkan Foto Jamaah yang tidak pantas atau spam. Satu Laporan per Pengguna per foto. */
const laporkan = butuhLogin
  .input(
    z.object({
      fotoId: z.uuid(),
      alasan: z.enum(reportReason.enumValues),
      catatan: z.string().trim().max(300, "Catatan maksimal 300 karakter").optional(),
    }),
  )
  .output(z.object({ dilaporkan: z.literal(true) }))
  .handler(async ({ input, context }) => {
    const [foto] = await context.db
      .select({ pengunggahId: communityPhotos.uploaderId })
      .from(communityPhotos)
      .innerJoin(places, eq(places.id, communityPhotos.placeId))
      .where(and(eq(communityPhotos.id, input.fotoId), FOTO_JAMAAH_TAMPIL, TEMPAT_TAMPIL));
    if (!foto) throw new ORPCError("NOT_FOUND", { message: "Foto tidak ditemukan" });
    if (foto.pengunggahId === context.pengguna.id) {
      throw new ORPCError("BAD_REQUEST", { message: "Kamu tidak bisa melaporkan fotomu sendiri" });
    }
    const baru = await context.db
      .insert(reports)
      .values({
        photoId: input.fotoId,
        reporterId: context.pengguna.id,
        reason: input.alasan,
        note: input.catatan || null,
        createdAt: context.clock.now(),
      })
      .onConflictDoNothing()
      .returning({ id: reports.id });
    if (!baru.length) {
      throw new ORPCError("CONFLICT", { message: "Kamu sudah melaporkan foto ini" });
    }
    return { dilaporkan: true as const };
  });

/**
 * Usulkan foto untuk Pemateri. Foto baru tampil di profilnya setelah disetujui Admin,
 * supaya foto orang tidak disalahgunakan.
 */
const usulkanPemateri = butuhLogin
  .input(z.object({ pemateriId: z.uuid(), berkas: z.file() }))
  .output(z.object({ id: z.uuid(), status: z.literal("pending") }))
  .handler(async ({ input, context }) => {
    const berkas = await bacaBerkasFoto(input.berkas);
    const { id } = await usulkanFotoPemateri(context.db, context.photoStorage, {
      pemateriId: input.pemateriId,
      pengunggahId: context.pengguna.id,
      berkas,
      sekarang: context.clock.now(),
    });
    return { id, status: "pending" as const };
  });

export const fotoRouter = { unggah, jatah, tempat: tempatFoto, laporkan, usulkanPemateri };
