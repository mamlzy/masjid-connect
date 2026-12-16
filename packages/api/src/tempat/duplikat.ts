import { places, type Db } from "@workspace/db";
import { and, asc, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { StatusTampilSchema } from "../kajian/schema.ts";
import { TEMPAT_TAMPIL, statusTampil } from "../tampil.ts";

/** Tempat dalam radius ini dari pin dicek kemiripan namanya. */
export const RADIUS_DUPLIKAT_METER = 50;
/** Skor trigram minimal agar dua nama Tempat dianggap mirip. */
export const AMBANG_NAMA_MIRIP = 0.6;

/** Tempat yang mirip dengan isian Pengguna, untuk ditawari dipakai atau dikonfirmasi. */
export const TempatMiripSchema = z.object({
  id: z.uuid(),
  jenis: z.enum(["mosque", "musalla", "building", "open_space"]),
  nama: z.string(),
  alamat: z.string().nullable(),
  status: StatusTampilSchema,
  jarakMeter: z.number(),
});
export type TempatMirip = z.infer<typeof TempatMiripSchema>;

/**
 * Nama tanpa kata jenis di depannya ("Masjid", "Musholla", "Gedung", ...), supaya dua masjid
 * bertetangga tidak dianggap mirip hanya karena sama-sama "Masjid". Bila sisanya kosong
 * (namanya hanya "Masjid"), nama utuh yang dipakai.
 */
function intiNama(nama: SQL | string): SQL {
  const kecil = sql`lower(${nama})`;
  const inti = sql`btrim(regexp_replace(${kecil}, '^\\s*(masjid|mesjid|musholl?a|mushall?a|musall?a|surau|langgar|gedung|aula|lapangan)\\y[\\s.,''-]*', ''))`;
  return sql`coalesce(nullif(${inti}, ''), ${kecil})`;
}

/**
 * Tempat tampil dalam 50 m dari `lokasi` yang namanya mirip `nama` (trigram, setelah kata
 * jenis dibuang): mirip utuh, atau salah satunya memuat yang lain ("Gedung Dakwah" vs
 * "Gedung Dakwah Lantai 2"). Terdekat dulu.
 */
export async function cariTempatMirip(
  db: Pick<Db, "select">,
  isian: { nama: string; lokasi: { lat: number; lng: number } },
): Promise<TempatMirip[]> {
  const titik = sql`ST_SetSRID(ST_MakePoint(${isian.lokasi.lng}, ${isian.lokasi.lat}), 4326)::geography`;
  const jarak = sql<number>`ST_Distance(${places.location}::geography, ${titik})`;
  const a = intiNama(isian.nama);
  const b = intiNama(sql`${places.name}`);
  const skor = sql`greatest(similarity(${a}, ${b}), strict_word_similarity(${a}, ${b}), strict_word_similarity(${b}, ${a}))`;

  const rows = await db
    .select({
      id: places.id,
      jenis: places.kind,
      nama: places.name,
      alamat: places.address,
      status: places.status,
      jarakMeter: jarak,
    })
    .from(places)
    .where(
      and(
        TEMPAT_TAMPIL,
        sql`ST_DWithin(${places.location}::geography, ${titik}, ${RADIUS_DUPLIKAT_METER})`,
        sql`${skor} >= ${AMBANG_NAMA_MIRIP}`,
      ),
    )
    .orderBy(asc(jarak), asc(places.id));

  return rows.map((r) => ({
    ...r,
    status: statusTampil(r.status),
    jarakMeter: Math.round(r.jarakMeter),
  }));
}
