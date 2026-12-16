import { archivePhotos, archivePhotoSyncs, places, type Db } from "@workspace/db";
import { and, asc, eq, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";

import { thumbnailCommons, type CommonsSource } from "./commons.ts";

export const ArchivePhotoSchema = z.object({
  file: z.string(),
  /** Thumbnail from Commons; images are never stored on the VPS. */
  thumbnail: z.string(),
  /** The file's page on Commons, for the attribution link. */
  page: z.string(),
  author: z.string().nullable(),
  license: z.string().nullable(),
  licenseUrl: z.string().nullable(),
  width: z.number().int(),
  height: z.number().int(),
});
export type ArchivePhoto = z.infer<typeof ArchivePhotoSchema>;

/** A Place's Archive Photos, in Commons order. */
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
  /** Places looked up on Commons. */
  synced: number;
  /** Places whose reference was removed, so their Archive Photos were dropped. */
  cleaned: number;
  /** Places whose lookup failed (retried on the next sync). */
  failed: number;
}

/**
 * Syncs Archive Photos: looks up Commons references that are new or changed since the
 * last sync, and drops the Archive Photos of Places whose reference is gone. Called after
 * the OSM import (`pnpm osm:import`) or on its own (`pnpm archive-photos:sync`).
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
    let files;
    try {
      files = await source.file(reference!);
    } catch (e) {
      failed += 1;
      console.warn(`[archive-photos] ${reference}: ${(e as Error).message}`);
      continue;
    }
    await db.transaction(async (tx) => {
      await tx.delete(archivePhotos).where(eq(archivePhotos.placeId, id));
      if (files.length) {
        await tx.insert(archivePhotos).values(
          files.map((photo, position) => ({
            placeId: id,
            position,
            fileName: photo.file,
            pageUrl: photo.page,
            author: photo.author,
            license: photo.license,
            licenseUrl: photo.licenseUrl,
            width: photo.width,
            height: photo.height,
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
