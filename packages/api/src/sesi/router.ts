import { kajian, tempat, type Db } from "@workspace/db";
import { KOTA, KOTA_IDS } from "@workspace/db/kota";
import { sholatBerikutnya, tanggalLokal } from "@workspace/jadwal";
import { and, eq, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import {
  JamSchema,
  KajianDenganSesiSchema,
  NamaSholatSchema,
  SesiSchema,
  TanggalSchema,
} from "../kajian/schema.ts";
import { kajianDenganSesi } from "../kajian/sesi.ts";
import { publik } from "../procedures.ts";
import { KAJIAN_DAN_TEMPAT_TAMPIL } from "../tampil.ts";
import { cocokFilterSesi, FilterSesiSchema, syaratFilter } from "./filter.ts";

/** Tempat sejauh ini dari titik pusat masih dianggap "di sekitar". */
export const RADIUS_SEKITAR_METER = 20_000;

const LokasiSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

/** Titik pusat pencarian: koordinat dari browser, atau kota pilihan bila izin lokasi ditolak. */
export const DariSchema = z.discriminatedUnion("jenis", [
  z.object({ jenis: z.literal("koordinat"), ...LokasiSchema.shape }),
  z.object({ jenis: z.literal("kota"), kota: z.enum(KOTA_IDS) }),
]);

export const KajianRingkasSchema = KajianDenganSesiSchema.omit({ sesi: true });

export const SesiSekitarSchema = z.object({
  sesi: SesiSchema,
  kajian: KajianRingkasSchema,
  tempat: z.object({
    id: z.uuid(),
    jenis: z.enum(["masjid", "musholla", "gedung", "ruang_terbuka"]),
    nama: z.string(),
    alamat: z.string().nullable(),
    lokasi: LokasiSchema,
    zonaWaktu: z.enum(["WIB", "WITA", "WIT"]),
    status: z.enum(["usulan", "terverifikasi"]),
  }),
  /** Jarak garis lurus dari titik pusat. */
  jarakMeter: z.number(),
});

export type SesiSekitar = z.infer<typeof SesiSekitarSchema>;

const sekitar = publik
  .input(
    z.object({
      dari: DariSchema,
      /** Default: hari ini di titik pusat. */
      tanggal: TanggalSchema.optional(),
      filter: FilterSesiSchema.optional(),
    }),
  )
  .output(
    z.object({
      /** Titik pusat yang dipakai, dengan zona waktunya. */
      pusat: LokasiSchema.extend({ zonaWaktu: z.enum(["WIB", "WITA", "WIT"]) }),
      tanggal: TanggalSchema,
      /** Sholat pertama setelah jam konteks di titik pusat; `waktu` ISO untuk hitung mundur. */
      sholatBerikutnya: z.object({
        sholat: NamaSholatSchema,
        tanggal: TanggalSchema,
        jam: JamSchema,
        waktu: z.iso.datetime(),
      }),
      /** "Sebentar lagi di dekatmu": Sesi pertama yang belum dimulai dan tidak libur. */
      sorotan: SesiSekitarSchema.nullable(),
      /** Urut jam mulai, lalu jarak. Termasuk yang sudah dimulai dan yang libur. */
      sesi: z.array(SesiSekitarSchema),
    }),
  )
  .handler(async ({ input, context }) => {
    const pusat = titikPusat(input.dari);
    const titik = sql`ST_SetSRID(ST_MakePoint(${pusat.lng}, ${pusat.lat}), 4326)::geography`;
    const jarak = sql<number>`ST_Distance(${tempat.lokasi}::geography, ${titik})`;

    const baris = await context.db
      .select({ kajian, tempat, jarak })
      .from(kajian)
      .innerJoin(tempat, eq(kajian.tempatId, tempat.id))
      .where(
        and(
          KAJIAN_DAN_TEMPAT_TAMPIL,
          syaratFilter(input.filter),
          sql`ST_DWithin(${tempat.lokasi}::geography, ${titik}, ${RADIUS_SEKITAR_METER})`,
        ),
      );

    const zona = await zonaDiSekitar(context.db, input.dari, titik);
    const sekarang = context.clock.now();
    const tanggal = input.tanggal ?? tanggalLokal(sekarang, zona);
    const sholat = sholatBerikutnya({ ...pusat, zonaWaktu: zona }, sekarang);
    const perKajian = new Map(baris.map((b) => [b.kajian.id, b]));
    const daftar = await kajianDenganSesi(
      context.db,
      baris.map((b) => ({
        kajian: b.kajian,
        tempat: { lat: b.tempat.lokasi.y, lng: b.tempat.lokasi.x, zonaWaktu: b.tempat.zonaWaktu },
      })),
      { dari: tanggal, sampai: tanggal },
    );

    const sesi = daftar.flatMap(({ sesi: semua, ...k }) => {
      const b = perKajian.get(k.id)!;
      return semua
        .filter((s) => cocokFilterSesi(s, input.filter))
        .map((s) => ({
          sesi: s,
          kajian: k,
          tempat: {
            id: b.tempat.id,
            jenis: b.tempat.jenis,
            nama: b.tempat.nama,
            alamat: b.tempat.alamat,
            lokasi: { lat: b.tempat.lokasi.y, lng: b.tempat.lokasi.x },
            zonaWaktu: b.tempat.zonaWaktu,
            status:
              b.tempat.status === "terverifikasi"
                ? ("terverifikasi" as const)
                : ("usulan" as const),
          },
          jarakMeter: Number(b.jarak),
        }));
    });

    const urut = sesi.toSorted(
      (a, b) => a.sesi.mulai.localeCompare(b.sesi.mulai) || a.jarakMeter - b.jarakMeter,
    );
    const sorotan = urut.find((s) => !s.sesi.libur && new Date(s.sesi.mulai) > sekarang);

    return {
      pusat: { ...pusat, zonaWaktu: zona },
      tanggal,
      sholatBerikutnya: {
        sholat: sholat.sholat,
        tanggal: sholat.tanggal,
        jam: sholat.jam,
        waktu: sholat.waktu.toISOString(),
      },
      sorotan: sorotan ?? null,
      sesi: urut,
    };
  });

/**
 * Zona waktu titik pusat. Kota pilihan semuanya WIB. Untuk koordinat dipakai zona Tempat
 * terdekat (diturunkan dari koordinatnya); tanpa Tempat di sekitar, anggap WIB.
 */
async function zonaDiSekitar(db: Db, dari: z.infer<typeof DariSchema>, titik: SQL) {
  if (dari.jenis === "kota") return "WIB";
  const [terdekat] = await db
    .select({ zonaWaktu: tempat.zonaWaktu })
    .from(tempat)
    .where(sql`ST_DWithin(${tempat.lokasi}::geography, ${titik}, ${RADIUS_SEKITAR_METER})`)
    .orderBy(sql`${tempat.lokasi}::geography <-> ${titik}`)
    .limit(1);
  return terdekat?.zonaWaktu ?? "WIB";
}

function titikPusat(dari: z.infer<typeof DariSchema>) {
  if (dari.jenis === "koordinat") return { lat: dari.lat, lng: dari.lng };
  const { pusat } = KOTA.find((k) => k.id === dari.kota)!;
  return { lat: pusat.y, lng: pusat.x };
}

export const sesiRouter = { sekitar };
