import { places, type Db } from "@workspace/db";
import { tambahHari, tanggalLokal } from "@workspace/jadwal";
import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { StatusTampilSchema } from "../kajian/schema.ts";
import { adaKajianAktif } from "../kajian/sesi.ts";
import { publik } from "../procedures.ts";
import { cariSesi } from "../sesi/cari.ts";
import { FilterSesiSchema } from "../sesi/filter.ts";
import { TEMPAT_TAMPIL, statusTampil, latLng } from "../tampil.ts";
import { zonaWaktuDariKoordinat } from "../zona-waktu.ts";

const LokasiSchema = z.object({ lng: z.number(), lat: z.number() });

/** Yang dibutuhkan pin dan ringkasan Tempat di bottom sheet Peta. */
export const PinTempatSchema = z.object({
  id: z.uuid(),
  jenis: z.enum(["mosque", "musalla", "building", "open_space"]),
  nama: z.string(),
  alamat: z.string().nullable(),
  lokasi: LokasiSchema,
  status: StatusTampilSchema,
  /** Punya Kajian aktif (Rutin, atau Sekali yang belum lewat): pin tampil lebih menonjol. */
  adaKajian: z.boolean(),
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

export const BatasPetaValidSchema = BatasPetaSchema.refine(
  (b) => b.barat < b.timur && b.selatan < b.utara,
  { message: "Batas peta tidak valid" },
);

export type BatasPeta = z.infer<typeof BatasPetaSchema>;

/** Syarat SQL: Tempat di dalam bounding box. */
export function dalamBatas({ barat, selatan, timur, utara }: BatasPeta): SQL {
  return sql`${places.location} && ST_MakeEnvelope(${barat}, ${selatan}, ${timur}, ${utara}, 4326)`;
}

/**
 * Rentang tanggal chip Peta: hari ini, atau tujuh hari ke depan tanpa chip "Hari ini".
 * "Hari ini" menurut zona waktu titik tengah area (WIB di luar Indonesia).
 */
export function rentangPeta(batas: BatasPeta, hariIni: boolean, sekarang: Date) {
  const zona =
    zonaWaktuDariKoordinat((batas.selatan + batas.utara) / 2, (batas.barat + batas.timur) / 2) ??
    "WIB";
  const dari = tanggalLokal(sekarang, zona);
  return { dari, sampai: hariIni ? dari : tambahHari(dari, 6) };
}

/**
 * Chip Peta. `hanyaTerverifikasi` menyembunyikan Tempat Usulan. Chip lain (Hari ini,
 * Khusus muslimah, Malam/rentang waktu, Live) menyaring Kajian: pin menonjol (`adaKajian`)
 * hanya bila Tempat punya Sesi yang cocok, hari ini atau tujuh hari ke depan tanpa
 * "Hari ini". Tempat lain tetap tampil sebagai pin redup.
 */
export const FilterPetaSchema = FilterSesiSchema.extend({
  /** Hanya Sesi hari ini (chip "Hari ini"). */
  hariIni: z.boolean().optional(),
});

export type FilterPeta = z.infer<typeof FilterPetaSchema>;

/** Ada chip yang menyaring Kajian (selain hanya terverifikasi). */
const adaChipKajian = (f: FilterPeta = {}) =>
  Boolean(f.hariIni || f.khususMuslimah || f.adaLive || f.waktu?.length);

/** Mulai zoom ini, peta menampilkan setiap Tempat sebagai pin tanpa clustering. */
export const ZOOM_TANPA_CLUSTER = 14;

/** Jarak gabung cluster dalam piksel layar (ubin MapLibre 512 px). */
const RADIUS_CLUSTER_PX = 50;

/** Batas pin per permintaan, supaya viewport yang sangat padat tetap ringan. */
const MAKS_PIN = 1000;

const tempatPeta = publik
  .input(
    z.object({
      batas: BatasPetaValidSchema,
      zoom: z.number().min(0).max(24),
      filter: FilterPetaSchema.optional(),
    }),
  )
  .output(z.object({ tempat: z.array(PinTempatSchema), cluster: z.array(ClusterTempatSchema) }))
  .handler(async ({ input, context }) => {
    const sekarang = context.clock.now();
    const tampil = and(
      dalamBatas(input.batas),
      TEMPAT_TAMPIL,
      input.filter?.hanyaTerverifikasi ? eq(places.status, "verified") : undefined,
    )!;
    const opsi = { filter: input.filter, batas: input.batas };

    if (input.zoom >= ZOOM_TANPA_CLUSTER) {
      return { tempat: await ambilPin(context.db, tampil, sekarang, opsi), cluster: [] };
    }

    const kelompok = await kelompokkan(context.db, tampil, input.zoom);
    const sendiri = kelompok.filter((k) => k.jumlah === 1).map((k) => k.id);
    return {
      tempat: sendiri.length
        ? await ambilPin(context.db, inArray(places.id, sendiri), sekarang, opsi)
        : [],
      cluster: kelompok
        .filter((k) => k.jumlah > 1)
        .map((k) => ({ jumlah: k.jumlah, lokasi: { lng: k.lng, lat: k.lat } })),
    };
  });

async function ambilPin(
  db: Db,
  where: SQL,
  sekarang: Date,
  { filter, batas }: { filter?: FilterPeta; batas: BatasPeta },
): Promise<PinTempat[]> {
  const rows = await db
    .select({
      id: places.id,
      jenis: places.kind,
      nama: places.name,
      alamat: places.address,
      lokasi: places.location,
      status: places.status,
      adaKajian: adaKajianAktif(sekarang, { hanyaTerverifikasi: filter?.hanyaTerverifikasi }),
    })
    .from(places)
    .where(where)
    .limit(MAKS_PIN);
  if (adaChipKajian(filter) && rows.length) {
    const cocok = await cariSesi(db, {
      diTempat: inArray(
        places.id,
        rows.map((r) => r.id),
      ),
      rentang: rentangPeta(batas, Boolean(filter?.hariIni), sekarang),
      filter,
    });
    const ids = new Set(cocok.map((s) => s.tempat.id));
    for (const row of rows) row.adaKajian = ids.has(row.id);
  }
  return rows.map((row) => ({
    id: row.id,
    jenis: row.jenis,
    nama: row.nama,
    alamat: row.alamat,
    lokasi: latLng(row.lokasi),
    status: statusTampil(row.status),
    adaKajian: row.adaKajian,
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
             ST_Centroid(ST_Collect(${places.location})) AS pusat,
             min(${places.id}::text) AS id
      FROM ${places}
      WHERE ${where}
      GROUP BY ST_SnapToGrid(${places.location}, ${sel})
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
