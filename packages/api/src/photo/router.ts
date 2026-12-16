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

import { checkBadges } from "../badges/contributions.ts";
import type { PhotoStorage } from "../context.ts";
import { requireLogin, publicProcedure } from "../procedures.ts";
import { VISIBLE_COMMUNITY_PHOTOS, VISIBLE_LECTURE, VISIBLE_PLACE } from "../visibility.ts";
import { ArchivePhotoSchema, loadArchivePhotos } from "./archive.ts";
import { countPhotoQuota, usePhotoQuota } from "./quota.ts";
import { proposeSpeakerPhoto } from "./speaker-photos.ts";
import { cleanWebp } from "./webp.ts";

/** File size limit. The client aims for ±300 KB; this is a loose server-side limit. */
export const PHOTO_SIZE_LIMIT = 1_000_000;
/** The client scales the longest side down to ±1600 px. */
export const PHOTO_SIDE_LIMIT = 2000;

export const CommunityPhotoSchema = z.object({
  id: z.uuid(),
  url: z.string(),
  width: z.number().int(),
  height: z.number().int(),
  lecture: z.object({ id: z.uuid(), title: z.string() }).nullable(),
  uploader: z.object({ id: z.string(), displayName: z.string() }),
  createdAt: z.iso.datetime({ offset: true }),
  /** The viewing User has already reported this photo (always false for anonymous). */
  reportedByMe: z.boolean(),
});
export type CommunityPhoto = z.infer<typeof CommunityPhotoSchema>;

export interface PhotoFile {
  width: number;
  height: number;
  /** WebP content with EXIF/XMP stripped. */
  content: Uint8Array;
}

/**
 * Checks an uploaded file: size, that it really is WebP (not just the client's mime type),
 * and the longest side. Any remaining EXIF/XMP is stripped.
 */
export async function readPhotoFile(file: File): Promise<PhotoFile> {
  if (file.size > PHOTO_SIZE_LIMIT) {
    throw new ORPCError("BAD_REQUEST", { message: "Foto terlalu besar. Ukuran maksimal 1 MB." });
  }
  const info = cleanWebp(new Uint8Array(await file.arrayBuffer()));
  if (!info) throw new ORPCError("BAD_REQUEST", { message: "Foto harus berformat WebP" });
  if (Math.max(info.width, info.height) > PHOTO_SIDE_LIMIT) {
    throw new ORPCError("BAD_REQUEST", {
      message: `Foto terlalu besar. Sisi terpanjang maksimal ${PHOTO_SIDE_LIMIT} px.`,
    });
  }
  return info;
}

async function ensurePlaceVisible(db: Db, placeId: string): Promise<void> {
  const [row] = await db
    .select({ id: places.id })
    .from(places)
    .where(and(eq(places.id, placeId), VISIBLE_PLACE));
  if (!row) throw new ORPCError("NOT_FOUND", { message: "Tempat tidak ditemukan" });
}

/**
 * Community Photos, newest first. `where` filters (by Place, id); public read paths must
 * include VISIBLE_COMMUNITY_PHOTOS.
 */
async function loadCommunityPhotos(
  db: Db,
  storage: PhotoStorage,
  where: SQL,
  userId: string | null,
): Promise<CommunityPhoto[]> {
  const reportedByMe = userId
    ? sql<boolean>`EXISTS (SELECT 1 FROM ${reports} WHERE ${reports.photoId} = ${communityPhotos.id} AND ${reports.reporterId} = ${userId})`
    : sql<boolean>`false`;
  const rows = await db
    .select({
      id: communityPhotos.id,
      key: communityPhotos.storageKey,
      width: communityPhotos.width,
      height: communityPhotos.height,
      createdAt: communityPhotos.createdAt,
      uploaderId: users.id,
      displayName: users.displayName,
      lectureId: lectures.id,
      lectureTitle: lectures.title,
      reportedByMe,
    })
    .from(communityPhotos)
    .innerJoin(users, eq(users.id, communityPhotos.uploaderId))
    // Lectures no longer visible (Rejected, Discontinued) are not mentioned.
    .leftJoin(lectures, and(eq(lectures.id, communityPhotos.lectureId), VISIBLE_LECTURE))
    .where(where)
    .orderBy(desc(communityPhotos.createdAt), desc(communityPhotos.id));
  return rows.map((r) => ({
    id: r.id,
    url: storage.publicUrl(r.key),
    width: r.width,
    height: r.height,
    lecture: r.lectureId ? { id: r.lectureId, title: r.lectureTitle! } : null,
    uploader: { id: r.uploaderId, displayName: r.displayName },
    createdAt: r.createdAt.toISOString(),
    reportedByMe: r.reportedByMe,
  }));
}

async function ensureLectureAtPlace(db: Db, lectureId: string, placeId: string) {
  const [row] = await db
    .select({ id: lectures.id })
    .from(lectures)
    .where(and(eq(lectures.id, lectureId), eq(lectures.placeId, placeId), VISIBLE_LECTURE));
  if (!row) throw new ORPCError("BAD_REQUEST", { message: "Kajian ini tidak ada di Tempat ini" });
}

/** Uploads a Community Photo for a Place. */
const upload = requireLogin
  .input(
    z.object({
      placeId: z.uuid(),
      /** The Lecture at this Place shown in the photo (optional). */
      lectureId: z.uuid().optional(),
      file: z.file(),
    }),
  )
  .output(CommunityPhotoSchema)
  .handler(async ({ input, context }) => {
    const { db, clock, photoStorage } = context;
    await ensurePlaceVisible(db, input.placeId);
    if (input.lectureId) await ensureLectureAtPlace(db, input.lectureId, input.placeId);
    const info = await readPhotoFile(input.file);

    const id = randomUUID();
    const key = `jamaah/${input.placeId}/${id}.webp`;
    const now = clock.now();
    await db.transaction(async (tx) => {
      await usePhotoQuota(tx, context.user.id, now);
      await tx.insert(communityPhotos).values({
        id,
        placeId: input.placeId,
        lectureId: input.lectureId,
        uploaderId: context.user.id,
        storageKey: key,
        width: info.width,
        height: info.height,
        sizeBytes: info.content.length,
        createdAt: now,
      });
      await checkBadges(tx, [context.user.id], now);
      await photoStorage.put(key, info.content, "image/webp");
    });
    const [photo] = await loadCommunityPhotos(
      db,
      photoStorage,
      eq(communityPhotos.id, id),
      context.user.id,
    );
    return photo!;
  });

/** A Place's photos for the Community Photo and Archive Photo tabs. */
const photoPlace = publicProcedure
  .input(z.object({ placeId: z.uuid() }))
  .output(
    z.object({ community: z.array(CommunityPhotoSchema), archive: z.array(ArchivePhotoSchema) }),
  )
  .handler(async ({ input, context }) => {
    await ensurePlaceVisible(context.db, input.placeId);
    return {
      community: await loadCommunityPhotos(
        context.db,
        context.photoStorage,
        and(eq(communityPhotos.placeId, input.placeId), VISIBLE_COMMUNITY_PHOTOS)!,
        context.user?.id ?? null,
      ),
      archive: await loadArchivePhotos(context.db, input.placeId),
    };
  });

/** Today's upload quota, to tell the User before an upload is rejected. */
const quota = requireLogin
  .output(
    z.object({
      limit: z.number().int(),
      used: z.number().int(),
      remaining: z.number().int(),
    }),
  )
  .handler(({ context }) => countPhotoQuota(context.db, context.user.id, context.clock.now()));

/** Reports an inappropriate or spam Community Photo. One Report per User per photo. */
const report = requireLogin
  .input(
    z.object({
      photoId: z.uuid(),
      reason: z.enum(reportReason.enumValues),
      note: z.string().trim().max(300, "Catatan maksimal 300 karakter").optional(),
    }),
  )
  .output(z.object({ reported: z.literal(true) }))
  .handler(async ({ input, context }) => {
    const [photo] = await context.db
      .select({ uploaderId: communityPhotos.uploaderId })
      .from(communityPhotos)
      .innerJoin(places, eq(places.id, communityPhotos.placeId))
      .where(and(eq(communityPhotos.id, input.photoId), VISIBLE_COMMUNITY_PHOTOS, VISIBLE_PLACE));
    if (!photo) throw new ORPCError("NOT_FOUND", { message: "Foto tidak ditemukan" });
    if (photo.uploaderId === context.user.id) {
      throw new ORPCError("BAD_REQUEST", { message: "Kamu tidak bisa melaporkan fotomu sendiri" });
    }
    const inserted = await context.db
      .insert(reports)
      .values({
        photoId: input.photoId,
        reporterId: context.user.id,
        reason: input.reason,
        note: input.note || null,
        createdAt: context.clock.now(),
      })
      .onConflictDoNothing()
      .returning({ id: reports.id });
    if (!inserted.length) {
      throw new ORPCError("CONFLICT", { message: "Kamu sudah melaporkan foto ini" });
    }
    return { reported: true as const };
  });

/**
 * Proposes a photo for a Speaker. It only appears on their profile once an Admin approves
 * it, so people's photos are not misused.
 */
const proposeSpeaker = requireLogin
  .input(z.object({ speakerId: z.uuid(), file: z.file() }))
  .output(z.object({ id: z.uuid(), status: z.literal("pending") }))
  .handler(async ({ input, context }) => {
    const file = await readPhotoFile(input.file);
    const { id } = await proposeSpeakerPhoto(context.db, context.photoStorage, {
      speakerId: input.speakerId,
      uploaderId: context.user.id,
      file,
      now: context.clock.now(),
    });
    return { id, status: "pending" as const };
  });

export const photoRouter = { upload, quota, place: photoPlace, report, proposeSpeaker };
