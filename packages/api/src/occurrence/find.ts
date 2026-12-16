import { lectures, places, type Db } from "@workspace/db";
import type { LocalDate } from "@workspace/schedule";
import { and, eq, sql, type SQL } from "drizzle-orm";

import { lectureWithOccurrences } from "../lecture/occurrences.ts";
import type { LectureWithOccurrences } from "../lecture/schema.ts";
import { VISIBLE_LECTURE_AND_PLACE, latLng, visibilityStatus } from "../visibility.ts";
import { matchesOccurrenceFilter, filterConditions, type OccurrenceFilter } from "./filter.ts";

export interface FoundOccurrence {
  occurrence: LectureWithOccurrences["occurrences"][number];
  lecture: Omit<LectureWithOccurrences, "occurrences">;
  place: {
    id: string;
    kind: (typeof places.$inferSelect)["kind"];
    name: string;
    address: string | null;
    location: { lat: number; lng: number };
    timeZone: (typeof places.$inferSelect)["timeZone"];
    status: "proposed" | "verified";
  };
  /** Straight-line distance from `point`; 0 if there is no point. */
  distanceMeters: number;
}

/**
 * Public Occurrences at Places matching `atPlace` (an SQL condition on `places`, e.g. a
 * radius or bounding box), within `range` (Place local dates), after the discovery filter.
 * By start time, then distance from `point`. Used by Home (`occurrence.nearby`) and the Map.
 */
export async function findOccurrences(
  db: Db,
  {
    atPlace,
    range,
    filter,
    point,
  }: {
    atPlace: SQL;
    range: { from: LocalDate; until: LocalDate };
    filter?: OccurrenceFilter;
    point?: SQL;
  },
): Promise<FoundOccurrence[]> {
  const distance = point
    ? sql<number>`ST_Distance(${places.location}::geography, ${point})`
    : sql<number>`0`;
  const rows = await db
    .select({ lecture: lectures, place: places, distance })
    .from(lectures)
    .innerJoin(places, eq(lectures.placeId, places.id))
    .where(and(VISIBLE_LECTURE_AND_PLACE, filterConditions(filter), atPlace));

  const perLecture = new Map(rows.map((row) => [row.lecture.id, row]));
  const list = await lectureWithOccurrences(
    db,
    rows.map((row) => ({
      lecture: row.lecture,
      place: { ...latLng(row.place.location), timeZone: row.place.timeZone },
    })),
    range,
  );

  const occurrences = list.flatMap(({ occurrences: all, ...k }) => {
    const row = perLecture.get(k.id)!;
    return all
      .filter((occurrence) => matchesOccurrenceFilter(occurrence, filter))
      .map((occurrence) => ({
        occurrence,
        lecture: k,
        place: {
          id: row.place.id,
          kind: row.place.kind,
          name: row.place.name,
          address: row.place.address,
          location: latLng(row.place.location),
          timeZone: row.place.timeZone,
          status: visibilityStatus(row.place.status),
        },
        distanceMeters: Number(row.distance),
      }));
  });
  return occurrences.toSorted(
    (a, b) =>
      a.occurrence.start.localeCompare(b.occurrence.start) || a.distanceMeters - b.distanceMeters,
  );
}
