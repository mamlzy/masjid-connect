import {
  lectures,
  lectureSpeakers,
  CORRECTABLE_FIELDS,
  speakers,
  places,
  editProposals,
  type CorrectableField,
  type LectureChanges,
  type PlaceChanges,
  type Tx,
} from "@workspace/db";
import { and, eq, inArray } from "drizzle-orm";

import { discontinueLecture } from "../lecture/discontinue.ts";
import { announceScheduleChange, readSchedule } from "../notification/schedule-change.ts";
import { timeZoneFromCoordinates } from "../time-zone.ts";
import { isPublicStatus } from "../visibility.ts";

/**
 * Applies a newly Verified Edit Proposal (through Confirmation or an Admin) to its Lecture or
 * Place. A Lecture or Place that is no longer public (e.g. Discontinued) is left unchanged.
 * Followers are told here when the schedule changes, so every way of Verifying an Edit Proposal
 * is covered.
 */
export async function applyEditProposal(tx: Tx, id: string): Promise<void> {
  const [row] = await tx.select().from(editProposals).where(eq(editProposals.id, id));
  if (!row) return;
  if (row.lectureId) {
    const changes = row.changes as LectureChanges;
    if (changes.discontinue) {
      await discontinueLecture(tx, row.lectureId, row.proposerId);
    } else {
      await applyToLecture(tx, row.lectureId, changes, row);
    }
  }
  if (row.placeId) await applyToPlace(tx, row.placeId, row.changes as PlaceChanges);
}

async function applyToLecture(
  tx: Tx,
  lectureId: string,
  value: Exclude<LectureChanges, { discontinue: true }>,
  editProposal: { id: string; proposerId: string | null },
) {
  const [k] = await tx
    .select({ status: lectures.status })
    .from(lectures)
    .where(eq(lectures.id, lectureId))
    .for("update");
  if (!k || !isPublicStatus(k.status)) return;

  const before = await readSchedule(tx, lectureId);
  const { speakerIds: speakerList, ...column } = value;
  const set: Partial<typeof lectures.$inferInsert> = { ...column };
  if (column.pattern) set.kind = column.pattern.kind === "one_off" ? "one_off" : "recurring";
  if (Object.keys(set).length) await tx.update(lectures).set(set).where(eq(lectures.id, lectureId));

  if (speakerList) {
    // Speakers an Admin merged since the proposal was made are replaced by their merge target.
    const target = new Map(
      (speakerList.length
        ? await tx
            .select({ id: speakers.id, mergedIntoId: speakers.mergedIntoId })
            .from(speakers)
            .where(inArray(speakers.id, speakerList))
        : []
      ).map((speaker) => [speaker.id, speaker.mergedIntoId ?? speaker.id]),
    );
    const ids = [...new Set(speakerList.flatMap((id) => target.get(id) ?? []))];
    await tx.delete(lectureSpeakers).where(eq(lectureSpeakers.lectureId, lectureId));
    if (ids.length) {
      await tx.insert(lectureSpeakers).values(
        ids.map((speakerId, order) => ({
          lectureId,
          speakerId,
          position: order,
        })),
      );
    }
    // Speakers become Verified as soon as one of their Lectures is Verified.
    if (k.status === "verified" && ids.length) {
      await tx
        .update(speakers)
        .set({ status: "verified" })
        .where(and(eq(speakers.status, "proposed"), inArray(speakers.id, ids)));
    }
  }
  if (before) await announceScheduleChange(tx, before, editProposal);
}

async function applyToPlace(tx: Tx, placeId: string, value: PlaceChanges) {
  const [t] = await tx
    .select({ status: places.status, correctedFields: places.correctedFields })
    .from(places)
    .where(eq(places.id, placeId))
    .for("update");
  if (!t || !isPublicStatus(t.status)) return;

  const { location, ...column } = value;
  const set: Partial<typeof places.$inferInsert> = { ...column };
  if (location) {
    set.location = { x: location.lng, y: location.lat };
    const zone = timeZoneFromCoordinates(location.lat, location.lng);
    if (zone) set.timeZone = zone;
  }
  // Fields corrected by a User are not overwritten by the next OSM import.
  const corrected = CORRECTABLE_FIELDS.filter((field: CorrectableField) => field in value);
  set.correctedFields = [...new Set([...t.correctedFields, ...corrected])];
  await tx.update(places).set(set).where(eq(places.id, placeId));
}
