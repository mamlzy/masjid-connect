import { archivePhotos, archivePhotoSyncs, places, type Db } from "@workspace/db";
import { and, asc, eq, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";

import { thumbnailCommons, type CommonsSource } from "./commons.ts";

export const ArchivePhotoSchema = z.object({
  file: z.string(),
  /** Thumbnail dari Commons; gambar tidak pernah disimpan di VPS. */
  thumbnail: z.string(),
  /** Halaman berkas di Commons, untuk tautan atribusi. */
  page: z.string(),
  author: z.string().nullable(),
  license: z.string().nullable(),
  licenseUrl: z.string().nullable(),
  width: z.number().int(),
  height: z.number().int(),
});
export type ArchivePhoto = z.infer<typeof ArchivePhotoSchema>;

/** Foto Arsip sebuah Tempat, sesuai urutan dari Commons. */
export async function loadArchivePhotos(db: Db, placeId: string): Promise<ArchivePhoto[]> {
  const rows = await db
    .select()
    .from(archivePhotos)
    .where(eq(archivePhotos.placeId, placeId))
    .orderBy(asc(archivePhotos.position));
  return rows.map((r) => ({
    file: r.fileName,
    thumbnail: thumbnailCommons(r.fileName),
    page: r.pageUrl,
    author: r.author,
    license: r.license,
    licenseUrl: r.licenseUrl,
    width: r.width,
    height: r.height,
  }));
}

export interface ArchiveSyncResult {
  /** Tempat yang ditelusuri ke Commons. */
  synced: number;
  /** Tempat yang referensinya dihapus, sehingga Foto Arsipnya dibuang. */
  cleaned: number;
  /** Tempat yang gagal ditelusuri (dicoba lagi pada sinkron berikutnya). */
  failed: number;
}

/**
 * Sinkronkan Foto Arsip: telusuri referensi Commons yang belum pernah atau sudah berubah
 * sejak sinkron terakhir, dan buang Foto Arsip Tempat yang referensinya hilang. Dipanggil
 * setelah impor OSM (`pnpm osm:impor`) atau sendiri (`pnpm foto:arsip`).
 */
export async function syncArchivePhotos(
  db: Db,
  source: CommonsSource,
  { now, limit = 5000 }: { now: Date; limit?: number },
): Promise<ArchiveSyncResult> {
  const cleaned = await db.transaction(async (tx) => {
    const stale = await tx
      .select({ id: archivePhotoSyncs.placeId })
      .from(archivePhotoSyncs)
      .innerJoin(places, eq(places.id, archivePhotoSyncs.placeId))
      .where(isNull(places.commonsRef));
    for (const { id } of stale) {
      await tx.delete(archivePhotos).where(eq(archivePhotos.placeId, id));
      await tx.delete(archivePhotoSyncs).where(eq(archivePhotoSyncs.placeId, id));
    }
    return stale.length;
  });

  const needed = await db
    .select({ id: places.id, reference: places.commonsRef })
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
    .limit(limit);

  let synced = 0;
  let failed = 0;
  for (const { id, reference } of needed) {
    let file;
    try {
      file = await source.file(reference!);
    } catch (e) {
      failed += 1;
      console.warn(`[archive-photos] ${reference}: ${(e as Error).message}`);
      continue;
    }
    await db.transaction(async (tx) => {
      await tx.delete(archivePhotos).where(eq(archivePhotos.placeId, id));
      if (file.length) {
        await tx.insert(archivePhotos).values(
          file.map((b, position) => ({
            placeId: id,
            position,
            fileName: b.file,
            pageUrl: b.page,
            author: b.author,
            license: b.license,
            licenseUrl: b.licenseUrl,
            width: b.width,
            height: b.height,
          })),
        );
      }
      await tx
        .insert(archivePhotoSyncs)
        .values({ placeId: id, commonsRef: reference!, syncedAt: now })
        .onConflictDoUpdate({
          target: archivePhotoSyncs.placeId,
          set: { commonsRef: reference!, syncedAt: now },
        });
    });
    synced += 1;
  }
  return { synced, cleaned, failed };
}
