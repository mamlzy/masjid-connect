import { ORPCError } from "@orpc/server";
import {
  reportReason,
  communityPhotos,
  reports,
  users,
  places,
  type Db,
  type Tx,
} from "@workspace/db";
import { aliasedTable, and, asc, eq, inArray, min } from "drizzle-orm";
import { z } from "zod";

import { checkOnHold } from "../confirmation/verification.ts";
import type { PhotoStorage } from "../context.ts";

const UserSummarySchema = z.object({ id: z.string(), displayName: z.string() });

/** One Community Photo with its unreviewed Reports, for the Admin queue. */
export const PhotoReportSchema = z.object({
  photo: z.object({
    id: z.uuid(),
    url: z.string(),
    place: z.object({ id: z.uuid(), name: z.string() }),
    uploader: UserSummarySchema.extend({ onHold: z.boolean() }),
    createdAt: z.iso.datetime({ offset: true }),
  }),
  reports: z.array(
    z.object({
      id: z.uuid(),
      reason: z.enum(reportReason.enumValues),
      note: z.string().nullable(),
      reporter: UserSummarySchema,
      createdAt: z.iso.datetime({ offset: true }),
    }),
  ),
});
export type PhotoReport = z.infer<typeof PhotoReportSchema>;

/**
 * Photos with open Reports, longest-reported first. Photos from On Hold accounts are
 * shown here too (Admins still need to see them).
 */
export async function listPhotoReports(
  db: Db,
  storage: PhotoStorage,
  limit: number,
): Promise<PhotoReport[]> {
  const pending = and(eq(reports.status, "open"), eq(communityPhotos.status, "visible"));
  const photos = await db
    .select({
      id: communityPhotos.id,
      key: communityPhotos.storageKey,
      createdAt: communityPhotos.createdAt,
      placeId: places.id,
      placeName: places.name,
      uploaderId: users.id,
      uploaderName: users.displayName,
      uploaderOnHold: users.onHold,
      first: min(reports.createdAt),
    })
    .from(reports)
    .innerJoin(communityPhotos, eq(communityPhotos.id, reports.photoId))
    .innerJoin(places, eq(places.id, communityPhotos.placeId))
    .innerJoin(users, eq(users.id, communityPhotos.uploaderId))
    .where(pending)
    .groupBy(communityPhotos.id, places.id, users.id)
    .orderBy(asc(min(reports.createdAt)), asc(communityPhotos.id))
    .limit(limit);
  if (!photos.length) return [];

  const reporter = aliasedTable(users, "reporter");
  const rows = await db
    .select({
      id: reports.id,
      photoId: reports.photoId,
      reason: reports.reason,
      note: reports.note,
      createdAt: reports.createdAt,
      reporterId: reporter.id,
      reporterName: reporter.displayName,
    })
    .from(reports)
    .innerJoin(reporter, eq(reporter.id, reports.reporterId))
    .where(
      and(
        eq(reports.status, "open"),
        inArray(
          reports.photoId,
          photos.map((f) => f.id),
        ),
      ),
    )
    .orderBy(asc(reports.createdAt), asc(reports.id));

  return photos.map((f) => ({
    photo: {
      id: f.id,
      url: storage.publicUrl(f.key),
      place: { id: f.placeId, name: f.placeName },
      uploader: {
        id: f.uploaderId,
        displayName: f.uploaderName,
        onHold: f.uploaderOnHold,
      },
      createdAt: f.createdAt.toISOString(),
    },
    reports: rows
      .filter((r) => r.photoId === f.id)
      .map((r) => ({
        id: r.id,
        reason: r.reason,
        note: r.note,
        reporter: { id: r.reporterId, displayName: r.reporterName },
        createdAt: r.createdAt.toISOString(),
      })),
  }));
}

/** Marks every open Report for this photo as reviewed. Returns how many were marked. */
async function markReviewed(tx: Tx, photoId: string, now: Date): Promise<number> {
  const rows = await tx
    .update(reports)
    .set({ status: "reviewed", reviewedAt: now })
    .where(and(eq(reports.photoId, photoId), eq(reports.status, "open")))
    .returning({ id: reports.id });
  return rows.length;
}

/**
 * Removes a reported Community Photo: it disappears from public view at once, its Reports
 * are closed, and the uploader is checked against the On Hold rule. The caller deletes the
 * file after the transaction succeeds (its key is returned).
 */
export async function removeReportedPhoto(
  tx: Tx,
  photoId: string,
  now: Date,
): Promise<{ key: string }> {
  const [photo] = await tx
    .select({ key: communityPhotos.storageKey, uploaderId: communityPhotos.uploaderId })
    .from(communityPhotos)
    .where(and(eq(communityPhotos.id, photoId), eq(communityPhotos.status, "visible")))
    .for("update");
  if (!photo) throw new ORPCError("NOT_FOUND", { message: "Foto tidak ditemukan" });
  await tx
    .update(communityPhotos)
    .set({ status: "removed", removedAt: now })
    .where(eq(communityPhotos.id, photoId));
  await markReviewed(tx, photoId, now);
  await checkOnHold(tx, photo.uploaderId);
  return { key: photo.key };
}

/** Dismisses a photo's Reports: the photo stays visible, its Reports are closed. */
export async function dismissReport(tx: Tx, photoId: string, now: Date): Promise<void> {
  if (!(await markReviewed(tx, photoId, now))) {
    throw new ORPCError("NOT_FOUND", { message: "Laporan tidak ditemukan" });
  }
}
