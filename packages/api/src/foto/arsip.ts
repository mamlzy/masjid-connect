import { archivePhotos, archivePhotoSyncs, places, type Db } from "@workspace/db";
import { and, asc, eq, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";

import { thumbnailCommons, type SumberCommons } from "./commons.ts";

export const FotoArsipSchema = z.object({
  berkas: z.string(),
  /** Thumbnail dari Commons; gambar tidak pernah disimpan di VPS. */
  thumbnail: z.string(),
  /** Halaman berkas di Commons, untuk tautan atribusi. */
  halaman: z.string(),
  pembuat: z.string().nullable(),
  lisensi: z.string().nullable(),
  lisensiUrl: z.string().nullable(),
  lebar: z.number().int(),
  tinggi: z.number().int(),
});
export type FotoArsip = z.infer<typeof FotoArsipSchema>;

/** Foto Arsip sebuah Tempat, sesuai urutan dari Commons. */
export async function muatFotoArsip(db: Db, tempatId: string): Promise<FotoArsip[]> {
  const rows = await db
    .select()
    .from(archivePhotos)
    .where(eq(archivePhotos.placeId, tempatId))
    .orderBy(asc(archivePhotos.position));
  return rows.map((r) => ({
    berkas: r.fileName,
    thumbnail: thumbnailCommons(r.fileName),
    halaman: r.pageUrl,
    pembuat: r.author,
    lisensi: r.license,
    lisensiUrl: r.licenseUrl,
    lebar: r.width,
    tinggi: r.height,
  }));
}

export interface HasilSinkronArsip {
  /** Tempat yang ditelusuri ke Commons. */
  disinkron: number;
  /** Tempat yang referensinya dihapus, sehingga Foto Arsipnya dibuang. */
  dibersihkan: number;
  /** Tempat yang gagal ditelusuri (dicoba lagi pada sinkron berikutnya). */
  gagal: number;
}

/**
 * Sinkronkan Foto Arsip: telusuri referensi Commons yang belum pernah atau sudah berubah
 * sejak sinkron terakhir, dan buang Foto Arsip Tempat yang referensinya hilang. Dipanggil
 * setelah impor OSM (`pnpm osm:impor`) atau sendiri (`pnpm foto:arsip`).
 */
export async function sinkronkanFotoArsip(
  db: Db,
  sumber: SumberCommons,
  { waktu, batas = 5000 }: { waktu: Date; batas?: number },
): Promise<HasilSinkronArsip> {
  const dibersihkan = await db.transaction(async (tx) => {
    const usang = await tx
      .select({ id: archivePhotoSyncs.placeId })
      .from(archivePhotoSyncs)
      .innerJoin(places, eq(places.id, archivePhotoSyncs.placeId))
      .where(isNull(places.commonsRef));
    for (const { id } of usang) {
      await tx.delete(archivePhotos).where(eq(archivePhotos.placeId, id));
      await tx.delete(archivePhotoSyncs).where(eq(archivePhotoSyncs.placeId, id));
    }
    return usang.length;
  });

  const perlu = await db
    .select({ id: places.id, referensi: places.commonsRef })
    .from(places)
    .leftJoin(archivePhotoSyncs, eq(archivePhotoSyncs.placeId, places.id))
    .where(
      and(
        isNotNull(places.commonsRef),
        or(
          isNull(archivePhotoSyncs.placeId),
          ne(archivePhotoSyncs.commonsRef, sql`${places.commonsRef}`),
        ),
      ),
    )
    .orderBy(asc(places.id))
    .limit(batas);

  let disinkron = 0;
  let gagal = 0;
  for (const { id, referensi } of perlu) {
    let berkas;
    try {
      berkas = await sumber.berkas(referensi!);
    } catch (e) {
      gagal += 1;
      console.warn(`[foto arsip] ${referensi}: ${(e as Error).message}`);
      continue;
    }
    await db.transaction(async (tx) => {
      await tx.delete(archivePhotos).where(eq(archivePhotos.placeId, id));
      if (berkas.length) {
        await tx.insert(archivePhotos).values(
          berkas.map((b, position) => ({
            placeId: id,
            position,
            fileName: b.berkas,
            pageUrl: b.halaman,
            author: b.pembuat,
            license: b.lisensi,
            licenseUrl: b.lisensiUrl,
            width: b.lebar,
            height: b.tinggi,
          })),
        );
      }
      await tx
        .insert(archivePhotoSyncs)
        .values({ placeId: id, commonsRef: referensi!, syncedAt: waktu })
        .onConflictDoUpdate({
          target: archivePhotoSyncs.placeId,
          set: { commonsRef: referensi!, syncedAt: waktu },
        });
    });
    disinkron += 1;
  }
  return { disinkron, dibersihkan, gagal };
}
