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

import { timeZoneFromCoordinates } from "../zona-waktu.ts";

/**
 * Terapkan Usulan Edit yang baru Terverifikasi (lewat Konfirmasi atau Admin) ke Kajian
 * atau Tempat-nya. Kajian yang sudah Ditolak/Berhenti tidak diubah lagi.
 */
export async function applyEditProposal(tx: Tx, id: string): Promise<void> {
  const [row] = await tx.select().from(editProposals).where(eq(editProposals.id, id));
  if (!row) return;
  if (row.lectureId) await applyToLecture(tx, row.lectureId, row.changes as LectureChanges);
  if (row.placeId) await applyToPlace(tx, row.placeId, row.changes as PlaceChanges);
}

async function applyToLecture(tx: Tx, lectureId: string, value: LectureChanges) {
  const [k] = await tx
    .select({ status: lectures.status })
    .from(lectures)
    .where(eq(lectures.id, lectureId))
    .for("update");
  if (!k || (k.status !== "proposed" && k.status !== "verified")) return;

  if (value.discontinue) {
    await tx.update(lectures).set({ status: "discontinued" }).where(eq(lectures.id, lectureId));
    return;
  }
  const { speakerIds: speakerList, ...column } = value;
  const set: Partial<typeof lectures.$inferInsert> = { ...column };
  if (column.pattern) set.kind = column.pattern.kind === "one_off" ? "one_off" : "recurring";
  if (Object.keys(set).length) await tx.update(lectures).set(set).where(eq(lectures.id, lectureId));

  if (speakerList) {
    // Pemateri yang sudah digabung Admin sejak usulan dibuat diganti tujuannya.
    const target = new Map(
      (speakerList.length
        ? await tx
            .select({ id: speakers.id, mergedIntoId: speakers.mergedIntoId })
            .from(speakers)
            .where(inArray(speakers.id, speakerList))
        : []
      ).map((p) => [p.id, p.mergedIntoId ?? p.id]),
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
    // Pemateri menjadi Terverifikasi begitu salah satu Kajian-nya Terverifikasi.
    if (k.status === "verified" && ids.length) {
      await tx
        .update(speakers)
        .set({ status: "verified" })
        .where(and(eq(speakers.status, "proposed"), inArray(speakers.id, ids)));
    }
  }
}

async function applyToPlace(tx: Tx, placeId: string, value: PlaceChanges) {
  const [t] = await tx
    .select({ status: places.status, correctedFields: places.correctedFields })
    .from(places)
    .where(eq(places.id, placeId))
    .for("update");
  if (!t || t.status === "rejected") return;

  const { location, ...column } = value;
  const set: Partial<typeof places.$inferInsert> = { ...column };
  if (location) {
    set.location = { x: location.lng, y: location.lat };
    const zone = timeZoneFromCoordinates(location.lat, location.lng);
    if (zone) set.timeZone = zone;
  }
  // Kolom yang dikoreksi Pengguna tidak ditimpa impor OSM berikutnya.
  const corrected = CORRECTABLE_FIELDS.filter((k: CorrectableField) => k in value);
  set.correctedFields = [...new Set([...t.correctedFields, ...corrected])];
  await tx.update(places).set(set).where(eq(places.id, placeId));
}
