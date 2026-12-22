import {
  editProposals,
  exceptions,
  lectures,
  lectureSpeakers,
  places,
  speakers,
  type LectureChanges,
  type Tx,
} from "@workspace/db";
import { and, arrayOverlaps, asc, eq, inArray, isNull, sql } from "drizzle-orm";

import { KEPT_EXCEPTION, KEPT_LECTURE_AND_PLACE } from "../visibility.ts";

/**
 * Withdraws those of `speakerIds` that `userId` created, that are still Proposed, and that no
 * Lecture, Exception or pending Edit Proposal uses. One that is hidden only because its proposer
 * is On Hold still counts, so it is complete if an Admin restores that account. Call inside the
 * transaction that stopped using them, after that change is saved, with the ids it used before
 * (merged ids are followed; ids of other people's or Verified Speakers are ignored).
 */
export async function withdrawUnusedSpeakers(
  tx: Tx,
  userId: string,
  speakerIds: string[],
): Promise<void> {
  if (!speakerIds.length) return;
  const named = await tx
    .select({ id: speakers.id, mergedIntoId: speakers.mergedIntoId })
    .from(speakers)
    .where(inArray(speakers.id, speakerIds));
  // `prepareSpeakers` locks the Speakers it reuses, so nobody can start using one meanwhile.
  const candidates = (
    await tx
      .select({ id: speakers.id })
      .from(speakers)
      .where(
        and(
          inArray(
            speakers.id,
            named.map((speaker) => speaker.mergedIntoId ?? speaker.id),
          ),
          eq(speakers.proposerId, userId),
          eq(speakers.status, "proposed"),
          isNull(speakers.mergedIntoId),
        ),
      )
      .orderBy(asc(speakers.id))
      .for("update")
  ).map((speaker) => speaker.id);
  if (!candidates.length) return;

  const used = await usedSpeakers(tx, candidates);
  const unused = candidates.filter((id) => !used.has(id));
  if (!unused.length) return;
  await tx.update(speakers).set({ status: "withdrawn" }).where(inArray(speakers.id, unused));
}

/** Which of `ids` (not merged into another Speaker) are still used. */
async function usedSpeakers(tx: Tx, ids: string[]): Promise<Set<string>> {
  const inLectures = await tx
    .select({ id: lectureSpeakers.speakerId })
    .from(lectureSpeakers)
    .innerJoin(lectures, eq(lectureSpeakers.lectureId, lectures.id))
    .innerJoin(places, eq(lectures.placeId, places.id))
    .where(and(inArray(lectureSpeakers.speakerId, ids), KEPT_LECTURE_AND_PLACE));
  const inExceptions = await tx
    .select({ ids: exceptions.speakerIds })
    .from(exceptions)
    .innerJoin(lectures, eq(exceptions.lectureId, lectures.id))
    .innerJoin(places, eq(lectures.placeId, places.id))
    .where(and(arrayOverlaps(exceptions.speakerIds, ids), KEPT_EXCEPTION, KEPT_LECTURE_AND_PLACE));
  // A merge rewrites Lectures and Exceptions but not Edit Proposals, which keep the old id.
  const merged = await tx
    .select({ id: speakers.id, target: speakers.mergedIntoId })
    .from(speakers)
    .where(inArray(speakers.mergedIntoId, ids));
  const target = new Map(merged.map((speaker) => [speaker.id, speaker.target!]));
  const inEditProposals = await tx
    .select({ changes: editProposals.changes })
    .from(editProposals)
    .innerJoin(lectures, eq(editProposals.lectureId, lectures.id))
    .innerJoin(places, eq(lectures.placeId, places.id))
    .where(
      and(
        eq(editProposals.status, "proposed"),
        KEPT_LECTURE_AND_PLACE,
        sql`${editProposals.changes} ? 'speakerIds'`,
      ),
    );
  return new Set([
    ...inLectures.map((r) => r.id),
    ...inExceptions.flatMap((r) => r.ids ?? []),
    ...inEditProposals
      .flatMap((r) => speakerIdsInChanges(r.changes))
      .map((id) => target.get(id) ?? id),
  ]);
}

/** The Speakers an Edit Proposal's `changes` would set; empty if it does not change them. */
export function speakerIdsInChanges(changes: object): string[] {
  return (changes as Exclude<LectureChanges, { discontinue: true }>).speakerIds ?? [];
}
