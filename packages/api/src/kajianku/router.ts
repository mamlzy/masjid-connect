import {
  ikutiPemateri,
  ikutiTempat,
  kajian,
  kajianPemateri,
  kehadiran,
  perubahan,
  tempat,
  type Db,
} from "@workspace/db";
import {
  pekanDari,
  susunKajianku,
  tambahHari,
  tanggalLokal,
  type KelompokWaktu,
  type Tanggal,
} from "@workspace/jadwal";
import { and, asc, between, eq, exists, inArray, ne, or, sql } from "drizzle-orm";
import { z } from "zod";

import {
  HariSchema,
  JamSchema,
  KajianDenganSesiSchema,
  PemateriRingkasSchema,
  SesiSchema,
  TanggalSchema,
} from "../kajian/schema.ts";
import { muatKajian } from "../kajian/sesi.ts";
import { butuhLogin } from "../procedures.ts";
import { bukanUsulanDitahan, KAJIAN_DAN_TEMPAT_TAMPIL } from "../tampil.ts";

export const KelompokWaktuSchema = z.enum([
  "subuh",
  "pagi_siang",
  "ashar",
  "maghrib",
  "isya",
] as const satisfies readonly KelompokWaktu[]);

export const SesiKajiankuSchema = z.object({
  kajian: KajianDenganSesiSchema.omit({ sesi: true }),
  tempat: z.object({
    id: z.uuid(),
    nama: z.string(),
    jenis: z.enum(["masjid", "musholla", "gedung", "ruang_terbuka"]),
    lokasi: z.object({ lng: z.number(), lat: z.number() }),
    zonaWaktu: z.enum(["WIB", "WITA", "WIT"]),
  }),
  sesi: SesiSchema,
  /** Pengguna sudah mencatat Kehadiran untuk Sesi ini. */
  hadir: z.boolean(),
});

export const KajiankuSchema = z.object({
  /** Hari ini (WIB) menurut jam konteks. */
  hariIni: TanggalSchema,
  /** Jam konteks, ISO. Tombol "Saya hadir" hanya untuk Sesi yang `mulai`-nya sudah lewat. */
  sekarang: z.iso.datetime(),
  /** Senin sampai Ahad; tiap hari berisi kelompok waktu sholat yang punya Sesi saja. */
  hari: z.array(
    z.object({
      tanggal: TanggalSchema,
      hari: HariSchema,
      kelompok: z.array(
        z.object({ waktu: KelompokWaktuSchema, sesi: z.array(SesiKajiankuSchema) }),
      ),
    }),
  ),
});

const PerubahanKajiankuSchema = z
  .discriminatedUnion("jenis", [
    z.object({ jenis: z.literal("libur") }),
    z.object({ jenis: z.literal("ganti_pemateri"), pemateri: z.array(PemateriRingkasSchema) }),
    z.object({ jenis: z.literal("ganti_jam"), jam: JamSchema }),
  ])
  .and(
    z.object({ id: z.uuid(), tanggal: TanggalSchema, status: z.enum(["usulan", "terverifikasi"]) }),
  );

/** Bahan untuk menyusun Kajianku di klien (`susunKajianku`) saat offline. */
export const KajiankuOfflineSchema = z.object({
  /** Pemilik data; klien menyimpannya per Pengguna. */
  penggunaId: z.string(),
  /** Jam konteks saat data dibuat, ISO. */
  dibuatPada: z.iso.datetime(),
  rentang: z.object({ dari: TanggalSchema, sampai: TanggalSchema }),
  kajian: z.array(
    z.object({
      kajian: KajianDenganSesiSchema.omit({ sesi: true }),
      tempat: SesiKajiankuSchema.shape.tempat,
      perubahan: z.array(PerubahanKajiankuSchema),
    }),
  ),
  pemateriDiikuti: z.array(z.uuid()),
  tempatDiikuti: z.array(z.uuid()),
  hadir: z.array(z.object({ kajianId: z.uuid(), tanggal: TanggalSchema })),
});

/**
 * Timeline Kajianku sepekan: Sesi dari Tempat yang diikuti, dari Kajian yang Pemateri
 * tetapnya diikuti, dan Sesi yang Pemateri penggantinya diikuti. Tanggal Sesi adalah
 * tanggal lokal Tempat; pekannya dihitung dari hari ini di WIB. Disusun dengan
 * `susunKajianku`, sama dengan yang dipakai klien saat offline.
 */
const pekan = butuhLogin
  .input(z.object({ tanggal: TanggalSchema.optional() }))
  .output(KajiankuSchema)
  .handler(async ({ input, context }) => {
    const sekarang = context.clock.now();
    const hariPekan = pekanDari(input.tanggal ?? tanggalLokal(sekarang, "WIB"));
    const rentang = { dari: hariPekan[0]!.tanggal, sampai: hariPekan[6]!.tanggal };
    const data = await dataKajianku(context.db, context.pengguna.id, rentang);
    return susunKajianku(data, { sekarang, tanggal: input.tanggal });
  });

/** Banyak pekan yang disimpan untuk offline, mulai pekan ini. */
export const PEKAN_OFFLINE = 4;

/**
 * Data Kajianku milik Pengguna ini untuk {@link PEKAN_OFFLINE} pekan mulai Senin pekan
 * ini (WIB): Kajian kandidat dengan Perubahan-nya, Ikuti, dan Kehadiran. Klien menyusun
 * Sesi darinya dengan modul jadwal bila offline.
 */
const offline = butuhLogin.output(KajiankuOfflineSchema).handler(async ({ context }) => {
  const sekarang = context.clock.now();
  const dari = pekanDari(tanggalLokal(sekarang, "WIB"))[0]!.tanggal;
  const rentang = { dari, sampai: tambahHari(dari, PEKAN_OFFLINE * 7 - 1) };
  const data = await dataKajianku(context.db, context.pengguna.id, rentang);
  return { penggunaId: context.pengguna.id, dibuatPada: sekarang.toISOString(), ...data };
});

/**
 * Bahan Kajianku dalam `rentang`: Kajian tampil yang mungkin punya Sesi untuk Pengguna
 * ini (Tempat diikuti, Pemateri tetap diikuti, atau Perubahan ganti Pemateri ke Pemateri
 * yang diikuti), plus Ikuti dan Kehadiran-nya. Penyaringan per Sesi ada di `susunKajianku`.
 */
export async function dataKajianku(db: Db, penggunaId: string, rentang: Rentang) {
  const pemateriDiikuti = db
    .select({ id: ikutiPemateri.pemateriId })
    .from(ikutiPemateri)
    .where(eq(ikutiPemateri.penggunaId, penggunaId));
  const tempatDiikuti = db
    .select({ id: ikutiTempat.tempatId })
    .from(ikutiTempat)
    .where(eq(ikutiTempat.penggunaId, penggunaId));

  const baris = await db
    .select({ kajian, tempat })
    .from(kajian)
    .innerJoin(tempat, eq(kajian.tempatId, tempat.id))
    .where(
      and(
        KAJIAN_DAN_TEMPAT_TAMPIL,
        or(
          inArray(kajian.tempatId, tempatDiikuti),
          exists(
            db
              .select({ x: sql`1` })
              .from(kajianPemateri)
              .where(
                and(
                  eq(kajianPemateri.kajianId, kajian.id),
                  inArray(kajianPemateri.pemateriId, pemateriDiikuti),
                ),
              ),
          ),
          exists(
            db
              .select({ x: sql`1` })
              .from(perubahan)
              .where(
                and(
                  eq(perubahan.kajianId, kajian.id),
                  ne(perubahan.status, "ditolak"),
                  bukanUsulanDitahan(perubahan),
                  between(perubahan.tanggal, rentang.dari, rentang.sampai),
                  sql`${perubahan.pemateri} && ARRAY(${pemateriDiikuti})`,
                ),
              ),
          ),
        ),
      ),
    )
    .orderBy(asc(kajian.id));

  const hadir = await db
    .select({ kajianId: kehadiran.kajianId, tanggal: kehadiran.tanggal })
    .from(kehadiran)
    .where(
      and(
        eq(kehadiran.penggunaId, penggunaId),
        between(kehadiran.tanggal, rentang.dari, rentang.sampai),
      ),
    )
    .orderBy(asc(kehadiran.tanggal), asc(kehadiran.kajianId));

  return {
    rentang,
    kajian: await muatKajian(
      db,
      baris.map((b) => ({
        kajian: b.kajian,
        tempat: {
          id: b.tempat.id,
          nama: b.tempat.nama,
          jenis: b.tempat.jenis,
          lokasi: { lng: b.tempat.lokasi.x, lat: b.tempat.lokasi.y },
          zonaWaktu: b.tempat.zonaWaktu,
        },
      })),
      rentang,
    ),
    pemateriDiikuti: (await pemateriDiikuti).map((r) => r.id).toSorted(),
    tempatDiikuti: (await tempatDiikuti).map((r) => r.id).toSorted(),
    hadir,
  };
}

type Rentang = { dari: Tanggal; sampai: Tanggal };

export const kajiankuRouter = { pekan, offline };
