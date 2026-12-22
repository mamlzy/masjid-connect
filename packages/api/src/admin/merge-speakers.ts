import { ORPCError } from "@orpc/server";
import {
  speakerPhotos,
  speakerFollows,
  lectureSpeakers,
  speakers,
  exceptions,
  type Tx,
} from "@workspace/db";
import { and, arrayContains, eq, isNull, sql } from "drizzle-orm";

import { isPublicStatus } from "../visibility.ts";

/** Merges text lists without duplicates (case-insensitive); the first occurrence wins. */
function mergeUnique(list: string[], except: string[] = []): string[] {
  const seen = new Set(except.map((x) => x.toLowerCase()));
  const result: string[] = [];
  for (const x of list) {
    const key = x.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(x);
  }
  return result;
}

async function speakerKey(tx: Tx, id: string, role: "source" | "target") {
  const [row] = await tx
    .select()
    .from(speakers)
    .where(and(eq(speakers.id, id), isNull(speakers.mergedIntoId)))
    .for("update");
  if (!row || (role === "target" && !isPublicStatus(row.status))) {
    throw new ORPCError("NOT_FOUND", {
      message: `Pemateri ${role === "source" ? "sumber" : "tujuan"} tidak ditemukan`,
    });
  }
  return row;
}

/**
 * Merges duplicate Speakers: Lectures (including Speaker-change Exceptions), aliases, links,
 * followers and photos move to the target. The source name becomes an alias of the target, so
 * searching by the old name still finds it. The source is marked `mergedIntoId` and is no
 * longer shown.
 */
export async function mergeSpeakers(
  tx: Tx,
  sourceId: string,
  targetId: string,
  now: Date,
): Promise<{ drop: string[] }> {
  if (sourceId === targetId) {
    throw new ORPCError("BAD_REQUEST", { message: "Pilih dua Pemateri yang berbeda" });
  }
  // Lock in a fixed id order so two concurrent merges cannot deadlock.
  const [first, second] = [sourceId, targetId].toSorted();
  const locked = new Map<string, typeof speakers.$inferSelect>();
  for (const id of [first!, second!]) {
    locked.set(id, await speakerKey(tx, id, id === sourceId ? "source" : "target"));
  }
  const source = locked.get(sourceId)!;
  const target = locked.get(targetId)!;

  // Lectures: a Lecture that already has both Speakers keeps just one.
  await tx.execute(sql`
    INSERT INTO ${lectureSpeakers} (lecture_id, speaker_id, position)
    SELECT lecture_id, ${targetId}, position FROM ${lectureSpeakers} WHERE speaker_id = ${sourceId}
    ON CONFLICT DO NOTHING`);
  await tx.delete(lectureSpeakers).where(eq(lectureSpeakers.speakerId, sourceId));

  const speakerChanged = await tx
    .select({ id: exceptions.id, speakers: exceptions.speakerIds })
    .from(exceptions)
    .where(arrayContains(exceptions.speakerIds, [sourceId]));
  for (const exception of speakerChanged) {
    const merged = [...new Set(exception.speakers!.map((id) => (id === sourceId ? targetId : id)))];
    await tx.update(exceptions).set({ speakerIds: merged }).where(eq(exceptions.id, exception.id));
  }

  await tx.execute(sql`
    INSERT INTO ${speakerFollows} (user_id, speaker_id, created_at)
    SELECT user_id, ${targetId}, created_at FROM ${speakerFollows} WHERE speaker_id = ${sourceId}
    ON CONFLICT DO NOTHING`);
  await tx.delete(speakerFollows).where(eq(speakerFollows.speakerId, sourceId));

  // One pending photo per User per Speaker: if the same uploader also has a pending photo on
  // the target, the source photo is rejected (the caller deletes its file after commit).
  const duplicatePending = await tx
    .update(speakerPhotos)
    .set({ status: "rejected", decidedAt: now })
    .where(
      and(
        eq(speakerPhotos.speakerId, sourceId),
        eq(speakerPhotos.status, "pending"),
        sql`EXISTS (SELECT 1 FROM ${speakerPhotos} AS other
          WHERE other.speaker_id = ${targetId} AND other.status = 'pending'
            AND other.uploader_id = ${speakerPhotos.uploaderId})`,
      ),
    )
    .returning({ key: speakerPhotos.storageKey });
  await tx
    .update(speakerPhotos)
    .set({ speakerId: targetId })
    .where(eq(speakerPhotos.speakerId, sourceId));

  await tx
    .update(speakers)
    .set({
      aliases: mergeUnique([...target.aliases, source.name, ...source.aliases], [target.name]),
      links: mergeUnique([...target.links, ...source.links]),
      // A Verified source means one of its Lectures is Verified, and that Lecture now belongs to the target.
      status: source.status === "verified" ? "verified" : target.status,
    })
    .where(eq(speakers.id, targetId));
  await tx.update(speakers).set({ mergedIntoId: targetId }).where(eq(speakers.id, sourceId));
  // Speakers previously merged into the source point straight at the target (no chains).
  await tx
    .update(speakers)
    .set({ mergedIntoId: targetId })
    .where(eq(speakers.mergedIntoId, sourceId));
  return { drop: duplicatePending.map((f) => f.key) };
}
