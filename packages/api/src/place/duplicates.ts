import { places, type Db } from "@workspace/db";
import { and, asc, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { VisibilityStatusSchema } from "../lecture/schema.ts";
import { VISIBLE_PLACE, visibilityStatus } from "../visibility.ts";

/** Places within this radius of the pin are checked for similar names. */
export const DUPLICATE_RADIUS_METERS = 50;
/** Minimum trigram score for two Place names to count as similar. */
export const SIMILAR_NAME_THRESHOLD = 0.6;

/** A Place similar to the User's input, offered for use or Confirmation. */
export const SimilarPlaceSchema = z.object({
  id: z.uuid(),
  kind: z.enum(["mosque", "musalla", "building", "open_space"]),
  name: z.string(),
  address: z.string().nullable(),
  status: VisibilityStatusSchema,
  distanceMeters: z.number(),
});
export type SimilarPlaces = z.infer<typeof SimilarPlaceSchema>;

/**
 * The name without its leading kind word ("Masjid", "Musholla", "Gedung", ...), so two
 * neighbouring mosques are not considered similar just because both are "Masjid". If nothing
 * is left (the name is just "Masjid"), the full name is used.
 */
function coreName(name: SQL | string): SQL {
  const small = sql`lower(${name})`;
  const core = sql`btrim(regexp_replace(${small}, '^\\s*(masjid|mesjid|musholl?a|mushall?a|musall?a|surau|langgar|gedung|aula|lapangan)\\y[\\s.,''-]*', ''))`;
  return sql`coalesce(nullif(${core}, ''), ${small})`;
}

/**
 * Visible Places within 50 m of `location` whose name is similar to `name` (trigram, after
 * dropping the kind word): similar as a whole, or one contains the other ("Gedung Dakwah"
 * vs "Gedung Dakwah Lantai 2"). Nearest first.
 */
export async function findSimilarPlaces(
  db: Pick<Db, "select">,
  fields: { name: string; location: { lat: number; lng: number } },
): Promise<SimilarPlaces[]> {
  const point = sql`ST_SetSRID(ST_MakePoint(${fields.location.lng}, ${fields.location.lat}), 4326)::geography`;
  const distance = sql<number>`ST_Distance(${places.location}::geography, ${point})`;
  const a = coreName(fields.name);
  const b = coreName(sql`${places.name}`);
  const score = sql`greatest(similarity(${a}, ${b}), strict_word_similarity(${a}, ${b}), strict_word_similarity(${b}, ${a}))`;

  const rows = await db
    .select({
      id: places.id,
      kind: places.kind,
      name: places.name,
      address: places.address,
      status: places.status,
      distanceMeters: distance,
    })
    .from(places)
    .where(
      and(
        VISIBLE_PLACE,
        sql`ST_DWithin(${places.location}::geography, ${point}, ${DUPLICATE_RADIUS_METERS})`,
        sql`${score} >= ${SIMILAR_NAME_THRESHOLD}`,
      ),
    )
    .orderBy(asc(distance), asc(places.id));

  return rows.map((r) => ({
    ...r,
    status: visibilityStatus(r.status),
    distanceMeters: Math.round(r.distanceMeters),
  }));
}
