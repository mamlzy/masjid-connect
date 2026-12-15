import { tempat, type Db } from "@workspace/db";
import { and, eq, inArray, ne, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { publik } from "../procedures.ts";

const LokasiSchema = z.object({ lng: z.number(), lat: z.number() });

/** Yang dibutuhkan pin dan ringkasan Tempat di bottom sheet Peta. */
export const PinTempatSchema = z.object({
  id: z.uuid(),
  jenis: z.enum(["masjid", "musholla", "gedung", "ruang_terbuka"]),
  nama: z.string(),
  alamat: z.string().nullable(),
  lokasi: LokasiSchema,
  status: z.enum(["usulan", "terverifikasi"]),
});

export type PinTempat = z.infer<typeof PinTempatSchema>;

export const ClusterTempatSchema = z.object({
  jumlah: z.number().int(),
  lokasi: LokasiSchema,
});

export const BatasPetaSchema = z.object({
  barat: z.number().min(-180).max(180),
  selatan: z.number().min(-90).max(90),
  timur: z.number().min(-180).max(180),
  utara: z.number().min(-90).max(90),
});

/** Mulai zoom ini, peta menampilkan setiap Tempat sebagai pin tanpa clustering. */
export const ZOOM_TANPA_CLUSTER = 14;

/** Jarak gabung cluster dalam piksel layar (ubin MapLibre 512 px). */
const RADIUS_CLUSTER_PX = 50;

/** Batas pin per permintaan, supaya viewport yang sangat padat tetap ringan. */
const MAKS_PIN = 1000;

const tempatPeta = publik
  .input(
    z.object({
      batas: BatasPetaSchema.refine((b) => b.barat < b.timur && b.selatan < b.utara, {
        message: "Batas peta tidak valid",
      }),
      zoom: z.number().min(0).max(24),
    }),
  )
  .output(z.object({ tempat: z.array(PinTempatSchema), cluster: z.array(ClusterTempatSchema) }))
  .handler(async ({ input, context }) => {
    const { barat, selatan, timur, utara } = input.batas;
    const tampil = and(
      sql`${tempat.lokasi} && ST_MakeEnvelope(${barat}, ${selatan}, ${timur}, ${utara}, 4326)`,
      ne(tempat.status, "ditolak"),
      eq(tempat.tersembunyi, false),
    )!;

    if (input.zoom >= ZOOM_TANPA_CLUSTER) {
      return { tempat: await ambilPin(context.db, tampil), cluster: [] };
    }

    const kelompok = await kelompokkan(context.db, tampil, input.zoom);
    const sendiri = kelompok.filter((k) => k.jumlah === 1).map((k) => k.id);
    return {
      tempat: sendiri.length ? await ambilPin(context.db, inArray(tempat.id, sendiri)) : [],
      cluster: kelompok
        .filter((k) => k.jumlah > 1)
        .map((k) => ({ jumlah: k.jumlah, lokasi: { lng: k.lng, lat: k.lat } })),
    };
  });

async function ambilPin(db: Db, where: SQL): Promise<PinTempat[]> {
  const rows = await db.select().from(tempat).where(where).limit(MAKS_PIN);
  return rows.map((row) => ({
    id: row.id,
    jenis: row.jenis,
    nama: row.nama,
    alamat: row.alamat,
    lokasi: { lng: row.lokasi.x, lat: row.lokasi.y },
    status: row.status === "terverifikasi" ? "terverifikasi" : "usulan",
  }));
}

/**
 * Clustering di server. Tempat dulu diringkas ke grid halus (seperempat radius)
 * agar jumlah titik dibatasi ukuran layar, bukan jumlah Tempat; lalu sel yang
 * berjarak <= radius digabung dengan DBSCAN. `id` hanya berarti bila jumlah = 1.
 */
async function kelompokkan(db: Db, where: SQL, zoom: number) {
  const radius = (360 / 2 ** zoom) * (RADIUS_CLUSTER_PX / 512);
  const sel = radius / 4;
  const { rows } = await db.execute<{ jumlah: number; lng: number; lat: number; id: string }>(sql`
    WITH sel AS (
      SELECT count(*)::int AS jumlah,
             ST_Centroid(ST_Collect(${tempat.lokasi})) AS pusat,
             min(${tempat.id}::text) AS id
      FROM ${tempat}
      WHERE ${where}
      GROUP BY ST_SnapToGrid(${tempat.lokasi}, ${sel})
    ), kelompok AS (
      SELECT *, ST_ClusterDBSCAN(pusat, eps := ${radius}, minpoints := 1) OVER () AS cid FROM sel
    )
    SELECT sum(jumlah)::int AS jumlah,
           ST_X(ST_Centroid(ST_Collect(pusat))) AS lng,
           ST_Y(ST_Centroid(ST_Collect(pusat))) AS lat,
           min(id) AS id
    FROM kelompok
    GROUP BY cid
  `);
  return rows.map((r) => ({ ...r, lng: Number(r.lng), lat: Number(r.lat) }));
}

export const petaRouter = { tempat: tempatPeta };
