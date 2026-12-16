import { lectures, lectureSpeakers, speakers, places, type Db } from "@workspace/db";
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
  /** Jarak ke Tempat terdekat tempat ia mengisi; null tanpa lokasi pencari atau tanpa Kajian. */
  distanceMeters: z.number().nullable(),
});

const PlaceResultSchema = z.object({
  id: z.uuid(),
  kind: z.enum(["mosque", "musalla", "building", "open_space"]),
  name: z.string(),
  address: z.string().nullable(),
  location: LocationSchema,
  status: VisibilityStatusSchema,
  /** Jarak dari lokasi pencari, null bila lokasinya tidak dikirim. */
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

/** Batas kecocokan trigram (0..1). Salah ketik ringan seperti "istiklal" skornya 0.5. */
export const THRESHOLD = 0.4;
/** Hasil per kelompok. */
const LIMIT = 8;
/** Hasil `cari.tempat` (kotak pencarian peta). */
const MAP_BOX_LIMIT = 3;

/** Penalti jarak: tiap 50 km mengurangi skor 1, paling banyak 0.3 (lihat `urutan`). */
const METERS_PER_SCORE = 50_000;
const MAX_DISTANCE_PENALTY = 0.3;

type Location = z.infer<typeof LocationSchema>;
/** Db atau transaksinya; pencarian berjalan dalam satu transaksi (lihat `gabungan`). */
type Query = Pick<Db, "select">;

/** Jarak (meter) dari kolom geometri Tempat ke lokasi pencari. */
function distanceFrom(column: SQL | typeof places.location, location: Location) {
  return sql`ST_Distance((${column})::geography, ST_SetSRID(ST_MakePoint(${location.lng}, ${location.lat}), 4326)::geography)`;
}

/**
 * Urutan hasil: kecocokan teks dikurangi penalti jarak, sehingga hasil yang sama
 * cocoknya didahulukan yang dekat, tapi yang jauh dan jauh lebih cocok tetap di atas.
 */
function order(score: SQL<number>, distance: SQL | null) {
  if (!distance) return [sql`${score} DESC`];
  return [
    sql`${score} - least(coalesce(${distance}, 'Infinity') / ${METERS_PER_SCORE}, ${MAX_DISTANCE_PENALTY}) DESC`,
    sql`${distance} ASC NULLS LAST`,
  ];
}

const numberOrNull = (x: unknown) => (x == null ? null : Number(x));

/** Gelar yang sering ikut diketik tapi bukan bagian nama ("ustadz adi hidayat"). */
const HONORIFICS =
  /^(ustadzah|ustadz|ustazah|ustaz|ustad|ust|ustdzh|syaikh|syekh|syeikh|kh|dr|prof|lc)\.?$/i;

/** Kueri tanpa kata gelar, kecuali bila kuerinya hanya gelar. */
export function withoutHonorific(q: string): string {
  const words = q.split(/\s+/).filter((k) => !HONORIFICS.test(k));
  return words.length ? words.join(" ") : q;
}

/**
 * Kecocokan trigram terbaik `q` dengan nama atau salah satu alias Pemateri.
 * Teks pendek (singkatan seperti "UAH") dibandingkan utuh, karena word_similarity
 * menganggap "UAH" dan "UAS" cukup mirip.
 */
export function speakerScore(q: string) {
  return sql<number>`(
    SELECT max(CASE WHEN length(x) <= 4 THEN similarity(${q}, x) ELSE word_similarity(${q}, x) END)
    FROM unnest(ARRAY[${speakers.name}] || ${speakers.aliases}) AS x
  )`;
}

async function searchSpeakers(db: Query, q: string, location: Location | undefined) {
  const score = speakerScore(withoutHonorific(q));
  // Jarak Pemateri = Tempat terdekat tempat ia mengisi Kajian yang tampil.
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
    // `<%` memakai indeks trigram nama (ribuan Tempat hasil impor OSM); ambangnya
    // di-set per transaksi oleh `gabungan`.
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

/** Jalankan `cari` dengan ambang trigram `AMBANG` (berlaku untuk `<%` dalam transaksi ini). */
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
      /** Lokasi pencari (GPS atau pusat kota pilihan); hasil di dekatnya didahulukan. */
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
      // `osm` hanya untuk `cari.tempat`; skema keluaran di atas membuangnya.
      places: await searchPlaces(tx, q, location),
      lectures: await searchLectures(tx, q, location),
    })),
  );

const MapPlaceResultSchema = PlaceResultSchema.extend({
  distanceMeters: z.number(),
  /** Objek OSM asal Tempat impor; null untuk Usulan jamaah dan data contoh. */
  osm: z.object({ type: z.enum(["node", "way", "relation"]), id: z.number() }).nullable(),
});

/**
 * Kotak pencarian di Peta dan Usulkan Tempat: hanya Tempat, paling banyak 3, yang
 * dekat tengah peta didahulukan.
 */
const mapPlaces = publicProcedure
  .input(
    z.object({
      q: z.string().trim().min(3).max(100),
      /** Tengah peta yang sedang dilihat (bukan GPS); jarak dihitung dari sini. */
      center: LocationSchema,
    }),
  )
  .output(z.array(MapPlaceResultSchema))
  .handler(async ({ input: { q, center }, context }) => {
    const result = await withThreshold(context.db, (tx) =>
      searchPlaces(tx, q, center, MAP_BOX_LIMIT),
    );
    return result.map((t) => ({ ...t, distanceMeters: Math.round(t.distanceMeters ?? 0) }));
  });

export const searchRouter = { combined, place: mapPlaces };
