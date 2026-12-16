import { randomUUID } from "node:crypto";

import { ORPCError } from "@orpc/server";
import { speakerPhotos, speakers, users, type Db, type Tx } from "@workspace/db";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import type { PhotoStorage } from "../context.ts";
import { VISIBLE_SPEAKER } from "../visibility.ts";
import type { PhotoFile } from "./router.ts";

/** A Speaker Photo awaiting Admin approval. */
export const PendingSpeakerPhotoSchema = z.object({
  id: z.uuid(),
  url: z.string(),
  speakers: z.object({
    id: z.uuid(),
    name: z.string(),
    honorific: z.string().nullable(),
    /** The photo shown now (replaced if this proposal is approved). */
    currentPhoto: z.string().nullable(),
  }),
  uploader: z.object({ id: z.string(), displayName: z.string(), onHold: z.boolean() }),
  createdAt: z.iso.datetime({ offset: true }),
});
export type PendingSpeakerPhoto = z.infer<typeof PendingSpeakerPhotoSchema>;

/**
 * Saves a proposed photo for a visible Speaker. One pending proposal per User per Speaker,
 * so the Admin queue is not flooded.
 */
export async function proposeSpeakerPhoto(
  db: Db,
  storage: PhotoStorage,
  data: { speakerId: string; uploaderId: string; file: PhotoFile; now: Date },
): Promise<{ id: string }> {
  const [p] = await db
    .select({ id: speakers.id })
    .from(speakers)
    .where(and(eq(speakers.id, data.speakerId), VISIBLE_SPEAKER));
  if (!p) throw new ORPCError("NOT_FOUND", { message: "Pemateri tidak ditemukan" });

  const id = randomUUID();
  const key = `pemateri/${data.speakerId}/${id}.webp`;
  const inserted = await db
    .insert(speakerPhotos)
    .values({
      id,
      speakerId: data.speakerId,
      uploaderId: data.uploaderId,
      storageKey: key,
      width: data.file.width,
      height: data.file.height,
      sizeBytes: data.file.content.length,
      createdAt: data.now,
    })
    .onConflictDoNothing()
    .returning({ id: speakerPhotos.id });
  if (!inserted.length) {
    throw new ORPCError("CONFLICT", {
      message: "Fotomu untuk Pemateri ini masih menunggu persetujuan Admin",
    });
  }
  await storage.put(key, data.file.content, "image/webp");
  return { id };
}

/** The visible photo URL per Speaker: the one most recently approved by an Admin. */
export async function visiblePhoto(
  db: Db | Tx,
  storage: PhotoStorage,
  speakerIds: string[],
): Promise<Map<string, string>> {
  if (!speakerIds.length) return new Map();
  const rows = await db
    .selectDistinctOn([speakerPhotos.speakerId], {
      speakerId: speakerPhotos.speakerId,
      key: speakerPhotos.storageKey,
    })
    .from(speakerPhotos)
    .where(and(inArray(speakerPhotos.speakerId, speakerIds), eq(speakerPhotos.status, "approved")))
    .orderBy(speakerPhotos.speakerId, desc(speakerPhotos.decidedAt), desc(speakerPhotos.createdAt));
  return new Map(rows.map((r) => [r.speakerId, storage.publicUrl(r.key)]));
}

/** The Speaker Photo queue, oldest first. */
export async function listSpeakerPhotos(
  db: Db,
  storage: PhotoStorage,
  limit: number,
): Promise<PendingSpeakerPhoto[]> {
  const rows = await db
    .select({
      id: speakerPhotos.id,
      key: speakerPhotos.storageKey,
      createdAt: speakerPhotos.createdAt,
      speakerId: speakers.id,
      name: speakers.name,
      honorific: speakers.honorific,
      uploaderId: users.id,
      displayName: users.displayName,
      onHold: users.onHold,
    })
    .from(speakerPhotos)
    .innerJoin(speakers, eq(speakers.id, speakerPhotos.speakerId))
    .innerJoin(users, eq(users.id, speakerPhotos.uploaderId))
    .where(eq(speakerPhotos.status, "pending"))
    .orderBy(asc(speakerPhotos.createdAt), asc(speakerPhotos.id))
    .limit(limit);
  const now = await visiblePhoto(
    db,
    storage,
    rows.map((r) => r.speakerId),
  );
  return rows.map((r) => ({
    id: r.id,
    url: storage.publicUrl(r.key),
    speakers: {
      id: r.speakerId,
      name: r.name,
      honorific: r.honorific,
      currentPhoto: now.get(r.speakerId) ?? null,
    },
    uploader: { id: r.uploaderId, displayName: r.displayName, onHold: r.onHold },
    createdAt: r.createdAt.toISOString(),
  }));
}

/**
 * Approves (shown at once, replacing the previous photo) or rejects a Speaker Photo.
 * If rejected, returns the file key the caller must delete after the transaction.
 */
export async function decideSpeakerPhoto(
  tx: Tx,
  id: string,
  decision: "approve" | "reject",
  now: Date,
): Promise<{ drop: string | null }> {
  const [photo] = await tx
    .select({ status: speakerPhotos.status, key: speakerPhotos.storageKey })
    .from(speakerPhotos)
    .where(eq(speakerPhotos.id, id))
    .for("update");
  if (!photo) throw new ORPCError("NOT_FOUND", { message: "Foto tidak ditemukan" });
  if (photo.status !== "pending") {
    throw new ORPCError("CONFLICT", { message: "Foto ini sudah diputuskan" });
  }
  const status = decision === "approve" ? "approved" : "rejected";
  await tx.update(speakerPhotos).set({ status, decidedAt: now }).where(eq(speakerPhotos.id, id));
  return { drop: status === "rejected" ? photo.key : null };
}
