import { places } from "@workspace/db";
import { KOTA, KOTA_IDS } from "@workspace/db/kota";
import { sholatBerikutnya, tanggalLokal } from "@workspace/jadwal";
import { sql } from "drizzle-orm";
import { z } from "zod";

import {
  JamSchema,
  KajianDenganSesiSchema,
  NamaSholatSchema,
  SesiSchema,
  TanggalSchema,
  ZonaWaktuSchema,
  StatusTampilSchema,
} from "../kajian/schema.ts";
import { BatasPetaValidSchema, dalamBatas, rentangPeta } from "../peta/router.ts";
import { publik } from "../procedures.ts";
import { latLng } from "../tampil.ts";
import { zonaWaktuDariKoordinat } from "../zona-waktu.ts";
import { cariSesi } from "./cari.ts";
import { FilterSesiSchema } from "./filter.ts";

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
    jenis: z.enum(["mosque", "musalla", "building", "open_space"]),
    nama: z.string(),
    alamat: z.string().nullable(),
    lokasi: LokasiSchema,
    zonaWaktu: ZonaWaktuSchema,
    status: StatusTampilSchema,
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
      pusat: LokasiSchema.extend({ zonaWaktu: ZonaWaktuSchema }),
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

    // Di luar Indonesia (misal laut lepas jauh) anggap WIB.
    const zona = zonaWaktuDariKoordinat(pusat.lat, pusat.lng) ?? "WIB";
    const sekarang = context.clock.now();
    const tanggal = input.tanggal ?? tanggalLokal(sekarang, zona);
    const sholat = sholatBerikutnya({ ...pusat, zonaWaktu: zona }, sekarang);
    const urut = await cariSesi(context.db, {
      diTempat: sql`ST_DWithin(${places.location}::geography, ${titik}, ${RADIUS_SEKITAR_METER})`,
      rentang: { dari: tanggal, sampai: tanggal },
      filter: input.filter,
      titik,
    });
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

/** Sesi yang ditampilkan bottom sheet Peta, paling banyak sekian. */
const MAKS_SESI_AREA = 50;

/** Sesi di area Peta yang terlihat, tanpa jarak (tidak ada titik pusat). */
export const SesiDiAreaSchema = SesiSekitarSchema.omit({ jarakMeter: true });

/**
 * Bottom sheet Peta: jumlah dan daftar Sesi di bounding box yang terlihat, dengan filter
 * chip yang sama dengan pin. Chip "Hari ini" (default) memakai hari ini; tanpa chip itu,
 * tujuh hari ke depan. "Hari ini" mengikuti zona waktu titik tengah area.
 */
const diArea = publik
  .input(
    z.object({
      batas: BatasPetaValidSchema,
      hariIni: z.boolean().default(true),
      filter: FilterSesiSchema.optional(),
    }),
  )
  .output(
    z.object({
      dari: TanggalSchema,
      sampai: TanggalSchema,
      /** Semua Sesi yang cocok, termasuk yang tidak muat di `sesi`. */
      jumlah: z.number().int(),
      /** Urut jam mulai; paling banyak 50. */
      sesi: z.array(SesiDiAreaSchema),
    }),
  )
  .handler(async ({ input, context }) => {
    const rentang = rentangPeta(input.batas, input.hariIni, context.clock.now());
    const sesi = await cariSesi(context.db, {
      diTempat: dalamBatas(input.batas),
      rentang,
      filter: input.filter,
    });
    return {
      ...rentang,
      jumlah: sesi.length,
      sesi: sesi
        .slice(0, MAKS_SESI_AREA)
        .map((s) => ({ sesi: s.sesi, kajian: s.kajian, tempat: s.tempat })),
    };
  });

function titikPusat(dari: z.infer<typeof DariSchema>) {
  if (dari.jenis === "koordinat") return { lat: dari.lat, lng: dari.lng };
  const { pusat } = KOTA.find((k) => k.id === dari.kota)!;
  return latLng(pusat);
}

export const sesiRouter = { sekitar, diArea };
