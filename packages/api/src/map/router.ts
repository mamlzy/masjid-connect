import { placeKind, places, type Db } from "@workspace/db";
import { addDays, localDate } from "@workspace/schedule";
import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { hasActiveLecture } from "../lecture/occurrences.ts";
import { VisibilityStatusSchema } from "../lecture/schema.ts";
import { OccurrenceFilterSchema } from "../occurrence/filter.ts";
import { findOccurrences } from "../occurrence/find.ts";
import { publicProcedure } from "../procedures.ts";
import { timeZoneFromCoordinates } from "../time-zone.ts";
import { VISIBLE_PLACE, visibilityStatus, latLng } from "../visibility.ts";

const LocationSchema = z.object({ lng: z.number(), lat: z.number() });

/** What the pin and the Place summary in the map bottom sheet need. */
export const PlacePinSchema = z.object({
  id: z.uuid(),
  kind: z.enum(placeKind.enumValues),
  name: z.string(),
  address: z.string().nullable(),
  location: LocationSchema,
  status: VisibilityStatusSchema,
  /** Has an active Lecture (Recurring, or One-off not yet past): the pin is more prominent. */
  hasLecture: z.boolean(),
});

export type PlacePin = z.infer<typeof PlacePinSchema>;

export const PlaceClusterSchema = z.object({
  count: z.number().int(),
  location: LocationSchema,
});

export const MapBoundsSchema = z.object({
  west: z.number().min(-180).max(180),
  south: z.number().min(-90).max(90),
  east: z.number().min(-180).max(180),
  north: z.number().min(-90).max(90),
});

export const ValidMapBoundsSchema = MapBoundsSchema.refine(
  (b) => b.west < b.east && b.south < b.north,
  { message: "Batas peta tidak valid" },
);

export type MapBounds = z.infer<typeof MapBoundsSchema>;

/** SQL condition: the Place is inside the bounding box. */
export function inBounds({ west, south, east, north }: MapBounds): SQL {
  return sql`${places.location} && ST_MakeEnvelope(${west}, ${south}, ${east}, ${north}, 4326)`;
}

/**
 * Date range for the map chips: today, or the next seven days without the "Hari ini" chip.
 * "Today" follows the time zone of the area's center point (WIB outside Indonesia).
 */
export function mapRange(bounds: MapBounds, today: boolean, now: Date) {
  const zone =
    timeZoneFromCoordinates((bounds.south + bounds.north) / 2, (bounds.west + bounds.east) / 2) ??
    "WIB";
  const from = localDate(now, zone);
  return { from, until: today ? from : addDays(from, 6) };
}

/**
 * Map chips. `verifiedOnly` hides Proposed Places. The other chips ("Hari ini",
 * "Khusus muslimah", "Malam"/time ranges, "Live") filter Lectures: a pin is prominent
 * (`hasLecture`) only when the Place has a matching Occurrence, today or in the next seven
 * days without "Hari ini". Other Places still show as dimmed pins.
 */
export const MapFilterSchema = OccurrenceFilterSchema.extend({
  /** Only today's Occurrences (the "Hari ini" chip). */
  today: z.boolean().optional(),
});

export type MapFilter = z.infer<typeof MapFilterSchema>;

/** Whether any chip filters Lectures (besides verified-only). */
const hasLectureChip = (f: MapFilter = {}) =>
  Boolean(f.today || f.womenOnly || f.hasLivestream || f.timings?.length);

/** From this zoom on, the map shows every Place as a pin without clustering. */
export const NO_CLUSTER_ZOOM = 14;

/** Cluster merge distance in screen pixels (MapLibre 512 px tiles). */
const RADIUS_CLUSTER_PX = 50;

/** Pin limit per request, so very dense viewports stay light. */
const MAX_PINS = 1000;

const mapPlaces = publicProcedure
  .input(
    z.object({
      bounds: ValidMapBoundsSchema,
      zoom: z.number().min(0).max(24),
      filter: MapFilterSchema.optional(),
    }),
  )
  .output(z.object({ places: z.array(PlacePinSchema), clusters: z.array(PlaceClusterSchema) }))
  .handler(async ({ input, context }) => {
    const now = context.clock.now();
    const visible = and(
      inBounds(input.bounds),
      VISIBLE_PLACE,
      input.filter?.verifiedOnly ? eq(places.status, "verified") : undefined,
    )!;
    const options = { filter: input.filter, bounds: input.bounds };

    if (input.zoom >= NO_CLUSTER_ZOOM) {
      return { places: await fetchPins(context.db, visible, now, options), clusters: [] };
    }

    const groups = await cluster(context.db, visible, input.zoom);
    const own = groups.filter((group) => group.count === 1).map((group) => group.id);
    return {
      places: own.length ? await fetchPins(context.db, inArray(places.id, own), now, options) : [],
      clusters: groups
        .filter((group) => group.count > 1)
        .map((group) => ({ count: group.count, location: { lng: group.lng, lat: group.lat } })),
    };
  });

async function fetchPins(
  db: Db,
  where: SQL,
  now: Date,
  { filter, bounds }: { filter?: MapFilter; bounds: MapBounds },
): Promise<PlacePin[]> {
  const rows = await db
    .select({
      id: places.id,
      kind: places.kind,
      name: places.name,
      address: places.address,
      location: places.location,
      status: places.status,
      hasLecture: hasActiveLecture(now, { verifiedOnly: filter?.verifiedOnly }),
    })
    .from(places)
    .where(where)
    .limit(MAX_PINS);
  if (hasLectureChip(filter) && rows.length) {
    const matches = await findOccurrences(db, {
      atPlace: inArray(
        places.id,
        rows.map((r) => r.id),
      ),
      range: mapRange(bounds, Boolean(filter?.today), now),
      filter,
    });
    const ids = new Set(matches.map((occurrence) => occurrence.place.id));
    for (const row of rows) row.hasLecture = ids.has(row.id);
  }
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    name: row.name,
    address: row.address,
    location: latLng(row.location),
    status: visibilityStatus(row.status),
    hasLecture: row.hasLecture,
  }));
}

/**
 * Server-side clustering. Places are first snapped to a fine grid (a quarter of the radius)
 * so the number of points is bounded by screen size, not by the number of Places; then cells
 * within the radius are merged with DBSCAN. `id` is only meaningful when count = 1.
 */
async function cluster(db: Db, where: SQL, zoom: number) {
  const radius = (360 / 2 ** zoom) * (RADIUS_CLUSTER_PX / 512);
  const cell = radius / 4;
  const { rows } = await db.execute<{ count: number; lng: number; lat: number; id: string }>(sql`
    WITH cells AS (
      SELECT count(*)::int AS count,
             ST_Centroid(ST_Collect(${places.location})) AS center,
             min(${places.id}::text) AS id
      FROM ${places}
      WHERE ${where}
      GROUP BY ST_SnapToGrid(${places.location}, ${cell})
    ), clusters AS (
      SELECT *, ST_ClusterDBSCAN(center, eps := ${radius}, minpoints := 1) OVER () AS cid FROM cells
    )
    SELECT sum(count)::int AS count,
           ST_X(ST_Centroid(ST_Collect(center))) AS lng,
           ST_Y(ST_Centroid(ST_Collect(center))) AS lat,
           min(id) AS id
    FROM clusters
    GROUP BY cid
  `);
  return rows.map((r) => ({ ...r, lng: Number(r.lng), lat: Number(r.lat) }));
}

export const mapRouter = { places: mapPlaces };
