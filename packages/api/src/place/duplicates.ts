import { places, type Db } from "@workspace/db";
import { and, asc, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { VisibilityStatusSchema } from "../lecture/schema.ts";
import { VISIBLE_PLACE, visibilityStatus } from "../visibility.ts";

/** Tempat dalam radius ini dari pin dicek kemiripan namanya. */
export const DUPLICATE_RADIUS_METERS = 50;
/** Skor trigram minimal agar dua nama Tempat dianggap mirip. */
export const SIMILAR_NAME_THRESHOLD = 0.6;

/** Tempat yang mirip dengan isian Pengguna, untuk ditawari dipakai atau dikonfirmasi. */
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
 * Nama tanpa kata jenis di depannya ("Masjid", "Musholla", "Gedung", ...), supaya dua masjid
 * bertetangga tidak dianggap mirip hanya karena sama-sama "Masjid". Bila sisanya kosong
 * (namanya hanya "Masjid"), nama utuh yang dipakai.
 */
function coreName(name: SQL | string): SQL {
  const small = sql`lower(${name})`;
  const core = sql`btrim(regexp_replace(${small}, '^\\s*(masjid|mesjid|musholl?a|mushall?a|musall?a|surau|langgar|gedung|aula|lapangan)\\y[\\s.,''-]*', ''))`;
  return sql`coalesce(nullif(${core}, ''), ${small})`;
}

/**
 * Tempat tampil dalam 50 m dari `lokasi` yang namanya mirip `nama` (trigram, setelah kata
 * jenis dibuang): mirip utuh, atau salah satunya memuat yang lain ("Gedung Dakwah" vs
 * "Gedung Dakwah Lantai 2"). Terdekat dulu.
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
