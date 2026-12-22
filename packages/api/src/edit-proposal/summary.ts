import {
  lectures,
  lectureSpeakers,
  speakers,
  places,
  editProposals,
  type Db,
  type LectureChanges,
  type PlaceChanges,
  type Tx,
} from "@workspace/db";
import { AUDIENCE_LABEL, FACILITY_LABEL, PLACE_KIND_LABEL } from "@workspace/db/label";
import { asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { speakerName, scheduleText } from "../share/text.ts";
import { latLng } from "../visibility.ts";

/** One field proposed to change, as display-ready text. null = empty. */
export const EditProposalDetailsSchema = z.object({
  label: z.string(),
  old: z.string().nullable(),
  new: z.string().nullable(),
});
export type EditProposalDetails = z.infer<typeof EditProposalDetailsSchema>;

export interface EditProposalSummary {
  target: { kind: "lecture" | "place"; id: string };
  /** Title of the edited Lecture or name of the edited Place. */
  targetName: string;
  place: { id: string; name: string };
  /** Proposes that the Lecture no longer exists (→ Discontinued). */
  discontinue: boolean;
  detailList: EditProposalDetails[];
}

type EditProposalRow = typeof editProposals.$inferSelect;

const coordinates = (location: { lat: number; lng: number }) =>
  `${location.lat.toFixed(6)}, ${location.lng.toFixed(6)}`;

/** Rough distance in meters between two points (good enough for "dipindah ±120 m"). */
function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.sqrt(x * x + y * y) * 6_371_000;
}

const facilityList = (f: (keyof typeof FACILITY_LABEL)[]) =>
  f.length
    ? f
        .map((x) => FACILITY_LABEL[x])
        .toSorted((a, b) => a.localeCompare(b, "id"))
        .join(", ")
    : null;

/**
 * Edit Proposal summary: the fields proposed to change, with their current and proposed
 * values. Current data is read fresh, so the summary always compares against the data in
 * effect now.
 */
export async function summarizeEditProposal(
  db: Db | Tx,
  rows: EditProposalRow[],
): Promise<Map<string, EditProposalSummary>> {
  const result = new Map<string, EditProposalSummary>();
  if (!rows.length) return result;

  const lectureId = [...new Set(rows.flatMap((r) => (r.lectureId ? [r.lectureId] : [])))];
  const placeId = [...new Set(rows.flatMap((r) => (r.placeId ? [r.placeId] : [])))];

  const lectureList = new Map(
    (lectureId.length
      ? await db
          .select({
            lecture: lectures,
            place: { id: places.id, name: places.name, zone: places.timeZone },
          })
          .from(lectures)
          .innerJoin(places, eq(lectures.placeId, places.id))
          .where(inArray(lectures.id, lectureId))
      : []
    ).map((r) => [r.lecture.id, r]),
  );
  const placeList = new Map(
    (placeId.length ? await db.select().from(places).where(inArray(places.id, placeId)) : []).map(
      (place) => [place.id, place],
    ),
  );

  // Current regular Speakers and the proposed Speakers.
  const currentSpeakers = new Map<string, string[]>();
  if (lectureId.length) {
    for (const r of await db
      .select({ lectureId: lectureSpeakers.lectureId, speakers })
      .from(lectureSpeakers)
      .innerJoin(speakers, eq(lectureSpeakers.speakerId, speakers.id))
      .where(inArray(lectureSpeakers.lectureId, lectureId))
      .orderBy(asc(lectureSpeakers.position))) {
      const list = currentSpeakers.get(r.lectureId) ?? [];
      list.push(speakerName(r.speakers));
      currentSpeakers.set(r.lectureId, list);
    }
  }
  const speakerId = [
    ...new Set(
      rows.flatMap((r) => (r.lectureId && "speakerIds" in r.changes && r.changes.speakerIds) || []),
    ),
  ];
  const proposedSpeakerName = new Map(
    (speakerId.length
      ? await db.select().from(speakers).where(inArray(speakers.id, speakerId))
      : []
    ).map((speaker) => [
      speaker.id,
      speakerName(speaker) + (speaker.status === "proposed" ? " (baru)" : ""),
    ]),
  );

  for (const r of rows) {
    if (r.lectureId) {
      const lecture = lectureList.get(r.lectureId);
      if (!lecture) continue;
      const proposed = r.changes as LectureChanges;
      const base = {
        target: { kind: "lecture" as const, id: lecture.lecture.id },
        targetName: lecture.lecture.title,
        place: { id: lecture.place.id, name: lecture.place.name },
      };
      if (proposed.discontinue) {
        result.set(r.id, { ...base, discontinue: true, detailList: [] });
        continue;
      }
      const detailList: EditProposalDetails[] = [];
      if (proposed.title !== undefined) {
        detailList.push({ label: "Judul", old: lecture.lecture.title, new: proposed.title });
      }
      if (proposed.pattern || proposed.timing) {
        detailList.push({
          label: "Jadwal",
          old: scheduleText(lecture.lecture.pattern, lecture.lecture.timing, lecture.place.zone),
          new: scheduleText(
            proposed.pattern ?? lecture.lecture.pattern,
            proposed.timing ?? lecture.lecture.timing,
            lecture.place.zone,
          ),
        });
      }
      if (proposed.speakerIds) {
        const old = currentSpeakers.get(lecture.lecture.id) ?? [];
        const newNames = proposed.speakerIds.map((id) => proposedSpeakerName.get(id) ?? "?");
        detailList.push({
          label: "Pemateri",
          old: old.length ? old.join(", ") : null,
          new: newNames.length ? newNames.join(", ") : null,
        });
      }
      if (proposed.topic !== undefined) {
        detailList.push({ label: "Tema", old: lecture.lecture.topic, new: proposed.topic });
      }
      if (proposed.audience) {
        detailList.push({
          label: "Audiens",
          old: AUDIENCE_LABEL[lecture.lecture.audience],
          new: AUDIENCE_LABEL[proposed.audience],
        });
      }
      if (proposed.livestreamUrl !== undefined) {
        detailList.push({
          label: "Link live",
          old: lecture.lecture.livestreamUrl,
          new: proposed.livestreamUrl,
        });
      }
      if (proposed.notes !== undefined) {
        detailList.push({ label: "Catatan", old: lecture.lecture.notes, new: proposed.notes });
      }
      result.set(r.id, { ...base, discontinue: false, detailList });
      continue;
    }

    const place = r.placeId ? placeList.get(r.placeId) : undefined;
    if (!place) continue;
    const proposedChanges = r.changes as PlaceChanges;
    const detailRows: EditProposalDetails[] = [];
    if (proposedChanges.name !== undefined)
      detailRows.push({ label: "Nama", old: place.name, new: proposedChanges.name });
    if (proposedChanges.kind) {
      detailRows.push({
        label: "Jenis",
        old: PLACE_KIND_LABEL[place.kind],
        new: PLACE_KIND_LABEL[proposedChanges.kind],
      });
    }
    if (proposedChanges.location) {
      const old = latLng(place.location);
      detailRows.push({
        label: "Posisi",
        old: coordinates(old),
        new: `${coordinates(proposedChanges.location)} (±${Math.round(distanceMeters(old, proposedChanges.location))} m)`,
      });
    }
    if (proposedChanges.address !== undefined) {
      detailRows.push({ label: "Patokan", old: place.address, new: proposedChanges.address });
    }
    if (proposedChanges.facilities) {
      detailRows.push({
        label: "Fasilitas",
        old: facilityList(place.facilities),
        new: facilityList(proposedChanges.facilities),
      });
    }
    result.set(r.id, {
      target: { kind: "place", id: place.id },
      targetName: place.name,
      place: { id: place.id, name: place.name },
      discontinue: false,
      detailList: detailRows,
    });
  }
  return result;
}
