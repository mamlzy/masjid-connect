import {
  placeKind,
  osmElementType,
  lectures,
  lectureSpeakers,
  speakers,
  places,
  type Db,
} from "@workspace/db";
import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { summarizeSpeaker } from "../lecture/occurrences.ts";
import { SpeakerSummarySchema, VisibilityStatusSchema } from "../lecture/schema.ts";
import { publicProcedure } from "../procedures.ts";
import {
  VISIBLE_LECTURE_AND_PLACE,
  VISIBLE_SPEAKER,
  VISIBLE_PLACE,
  visibilityStatus,
  latLng,
} from "../visibility.ts";

const LocationSchema = z.object({
  lng: z.number().min(-180).max(180),
  lat: z.number().min(-90).max(90),
});

const SpeakerResultSchema = SpeakerSummarySchema.extend({
  alias: z.array(z.string()),
  /** Distance to the nearest Place where they teach; null without a searcher location or Lectures. */
  distanceMeters: z.number().nullable(),
});

const PlaceResultSchema = z.object({
  id: z.uuid(),
  kind: z.enum(placeKind.enumValues),
  name: z.string(),
  address: z.string().nullable(),
  location: LocationSchema,
  status: VisibilityStatusSchema,
  /** Distance from the searcher's location, null if no location was sent. */
  distanceMeters: z.number().nullable(),
});

const LectureResultSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  topic: z.string().nullable(),
  status: VisibilityStatusSchema,
  place: z.object({ id: z.uuid(), name: z.string() }),
  speakers: z.array(SpeakerSummarySchema),
  distanceMeters: z.number().nullable(),
});

/** Trigram match threshold (0..1). A light typo such as "istiklal" scores 0.5. */
export const THRESHOLD = 0.4;
/** Results per group. */
const LIMIT = 8;
/** Results of `search.places` (the map search box). */
const MAP_BOX_LIMIT = 3;

/** Distance penalty: every 50 km takes 1 off the score, at most 0.3 (see `order`). */
const METERS_PER_SCORE = 50_000;
const MAX_DISTANCE_PENALTY = 0.3;

type Location = z.infer<typeof LocationSchema>;
/** A Db or its transaction; a search runs in one transaction (see `withThreshold`). */
type Query = Pick<Db, "select">;

/** Distance (meters) from a Place geometry column to the searcher's location. */
function distanceFrom(column: SQL | typeof places.location, location: Location) {
  return sql`ST_Distance((${column})::geography, ST_SetSRID(ST_MakePoint(${location.lng}, ${location.lat}), 4326)::geography)`;
}

/**
 * Result order: text match minus a distance penalty, so among equally good matches the
 * nearer comes first, but a far one that matches much better still ranks higher.
 */
function order(score: SQL<number>, distance: SQL | null) {
  if (!distance) return [sql`${score} DESC`];
  return [
    sql`${score} - least(coalesce(${distance}, 'Infinity') / ${METERS_PER_SCORE}, ${MAX_DISTANCE_PENALTY}) DESC`,
    sql`${distance} ASC NULLS LAST`,
  ];
}

const numberOrNull = (x: unknown) => (x == null ? null : Number(x));

/** Honorifics often typed along but not part of the name ("ustadz adi hidayat"). */
const HONORIFICS =
  /^(ustadzah|ustadz|ustazah|ustaz|ustad|ust|ustdzh|syaikh|syekh|syeikh|kh|dr|prof|lc)\.?$/i;

/** The query without honorific words, unless the query is only honorifics. */
export function withoutHonorific(q: string): string {
  const words = q.split(/\s+/).filter((word) => !HONORIFICS.test(word));
  return words.length ? words.join(" ") : q;
}

/**
 * Best trigram match of `q` against the Speaker's name or any alias. Short text
 * (abbreviations like "UAH") is compared whole, because word_similarity considers "UAH"
 * and "UAS" similar enough.
 */
export function speakerScore(q: string) {
  return sql<number>`(
    SELECT max(CASE WHEN length(x) <= 4 THEN similarity(${q}, x) ELSE word_similarity(${q}, x) END)
    FROM unnest(ARRAY[${speakers.name}] || ${speakers.aliases}) AS x
  )`;
}

async function searchSpeakers(db: Query, q: string, location: Location | undefined) {
  const score = speakerScore(withoutHonorific(q));
  // A Speaker's distance = the nearest Place where they teach a visible Lecture.
  const distance = location
    ? sql`(
        SELECT min(${distanceFrom(places.location, location)})
        FROM ${lectureSpeakers}
        JOIN ${lectures} ON ${lectures.id} = ${lectureSpeakers.lectureId}
        JOIN ${places} ON ${places.id} = ${lectures.placeId}
        WHERE ${lectureSpeakers.speakerId} = ${speakers.id} AND ${VISIBLE_LECTURE_AND_PLACE}
      )`
    : null;
  const rows = await db
    .select({ speakers, distance: distance ?? sql`NULL` })
    .from(speakers)
    .where(and(VISIBLE_SPEAKER, sql`${score} >= ${THRESHOLD}`))
    .orderBy(...order(score, distance), asc(speakers.id))
    .limit(LIMIT);
  return rows.map((r) => ({
    ...summarizeSpeaker(r.speakers),
    alias: r.speakers.aliases,
    distanceMeters: numberOrNull(r.distance),
  }));
}

async function searchPlaces(db: Query, q: string, location: Location | undefined, limit = LIMIT) {
  const score = sql<number>`word_similarity(${q}, ${places.name})`;
  const distance = location ? distanceFrom(places.location, location) : null;
  const rows = await db
    .select({ place: places, distance: distance ?? sql`NULL` })
    .from(places)
    // `<%` uses the name trigram index (thousands of OSM-imported Places); its threshold
    // is set per transaction by `withThreshold`.
    .where(and(VISIBLE_PLACE, sql`${q} <% ${places.name}`))
    .orderBy(...order(score, distance), asc(places.id))
    .limit(limit);
  return rows.map(({ place: t, distance: j }) => ({
    id: t.id,
    kind: t.kind,
    name: t.name,
    address: t.address,
    location: latLng(t.location),
    status: visibilityStatus(t.status),
    distanceMeters: numberOrNull(j),
    osm: t.osmType && t.osmId != null ? { type: t.osmType, id: t.osmId } : null,
  }));
}

async function searchLectures(db: Query, q: string, location: Location | undefined) {
  const score = sql<number>`greatest(word_similarity(${q}, ${lectures.title}), word_similarity(${q}, coalesce(${lectures.topic}, '')))`;
  const distance = location ? distanceFrom(places.location, location) : null;
  const rows = await db
    .select({
      lecture: lectures,
      place: { id: places.id, name: places.name },
      distance: distance ?? sql`NULL`,
    })
    .from(lectures)
    .innerJoin(places, eq(lectures.placeId, places.id))
    .where(and(VISIBLE_LECTURE_AND_PLACE, sql`${score} >= ${THRESHOLD}`))
    .orderBy(...order(score, distance), asc(lectures.id))
    .limit(LIMIT);
  if (!rows.length) return [];

  const relations = await db
    .select({ lectureId: lectureSpeakers.lectureId, speakers })
    .from(lectureSpeakers)
    .innerJoin(speakers, eq(lectureSpeakers.speakerId, speakers.id))
    .where(
      and(
        inArray(
          lectureSpeakers.lectureId,
          rows.map((r) => r.lecture.id),
        ),
        VISIBLE_SPEAKER,
      ),
    )
    .orderBy(asc(lectureSpeakers.position));

  return rows.map(({ lecture: k, place: t, distance: j }) => ({
    id: k.id,
    title: k.title,
    topic: k.topic,
    status: visibilityStatus(k.status),
    place: t,
    speakers: relations
      .filter((r) => r.lectureId === k.id)
      .map((r) => summarizeSpeaker(r.speakers)),
    distanceMeters: numberOrNull(j),
  }));
}

/** Runs `search` with trigram threshold `THRESHOLD` (applies to `<%` within this transaction). */
function withThreshold<T>(db: Db, search: (tx: Query) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT set_config('pg_trgm.word_similarity_threshold', ${String(THRESHOLD)}, true)`,
    );
    return search(tx);
  });
}

const combined = publicProcedure
  .input(
    z.object({
      q: z.string().trim().min(1).max(100),
      /** The searcher's location (GPS or the chosen city's center); nearby results come first. */
      location: LocationSchema.optional(),
    }),
  )
  .output(
    z.object({
      speakers: z.array(SpeakerResultSchema),
      places: z.array(PlaceResultSchema),
      lectures: z.array(LectureResultSchema),
    }),
  )
  .handler(({ input: { q, location }, context }) =>
    withThreshold(context.db, async (tx) => ({
      speakers: await searchSpeakers(tx, q, location),
      // `osm` is only for `search.places`; the output schema above strips it.
      places: await searchPlaces(tx, q, location),
      lectures: await searchLectures(tx, q, location),
    })),
  );

const MapPlaceResultSchema = PlaceResultSchema.extend({
  distanceMeters: z.number(),
  /** Source OSM object of an imported Place; null for community proposals and sample data. */
  osm: z.object({ type: z.enum(osmElementType.enumValues), id: z.number() }).nullable(),
});

/**
 * Search box on the Map and in Propose Place: Places only, at most 3, those near the map
 * center first.
 */
const mapPlaces = publicProcedure
  .input(
    z.object({
      q: z.string().trim().min(3).max(100),
      /** Center of the map being viewed (not GPS); distance is measured from here. */
      center: LocationSchema,
    }),
  )
  .output(z.array(MapPlaceResultSchema))
  .handler(async ({ input: { q, center }, context }) => {
    const result = await withThreshold(context.db, (tx) =>
      searchPlaces(tx, q, center, MAP_BOX_LIMIT),
    );
    return result.map((place) => ({
      ...place,
      distanceMeters: Math.round(place.distanceMeters ?? 0),
    }));
  });

export const searchRouter = { combined, places: mapPlaces };
