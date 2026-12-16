import {
  speakerFollows,
  placeFollows,
  lectures,
  lectureSpeakers,
  attendances,
  exceptions,
  places,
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
import { and, asc, between, eq, exists, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";

import {
  HariSchema,
  JamSchema,
  KajianDenganSesiSchema,
  PemateriRingkasSchema,
  SesiSchema,
  TanggalSchema,
  ZonaWaktuSchema,
  StatusTampilSchema,
} from "../kajian/schema.ts";
import { muatKajian } from "../kajian/sesi.ts";
import { butuhLogin } from "../procedures.ts";
import { KAJIAN_DAN_TEMPAT_TAMPIL, PERUBAHAN_TAMPIL, latLng } from "../tampil.ts";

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
    jenis: z.enum(["mosque", "musalla", "building", "open_space"]),
    lokasi: z.object({ lng: z.number(), lat: z.number() }),
    zonaWaktu: ZonaWaktuSchema,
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
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("cancelled") }),
    z.object({ kind: z.literal("speaker_changed"), pemateri: z.array(PemateriRingkasSchema) }),
    z.object({ kind: z.literal("time_changed"), jam: JamSchema }),
  ])
  .and(z.object({ id: z.uuid(), tanggal: TanggalSchema, status: StatusTampilSchema }));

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
    .select({ id: speakerFollows.speakerId })
    .from(speakerFollows)
    .where(eq(speakerFollows.userId, penggunaId));
  const tempatDiikuti = db
    .select({ id: placeFollows.placeId })
    .from(placeFollows)
    .where(eq(placeFollows.userId, penggunaId));

  const baris = await db
    .select({ kajian: lectures, tempat: places })
    .from(lectures)
    .innerJoin(places, eq(lectures.placeId, places.id))
    .where(
      and(
        KAJIAN_DAN_TEMPAT_TAMPIL,
        or(
          inArray(lectures.placeId, tempatDiikuti),
          exists(
            db
              .select({ x: sql`1` })
              .from(lectureSpeakers)
              .where(
                and(
                  eq(lectureSpeakers.lectureId, lectures.id),
                  inArray(lectureSpeakers.speakerId, pemateriDiikuti),
                ),
              ),
          ),
          exists(
            db
              .select({ x: sql`1` })
              .from(exceptions)
              .where(
                and(
                  eq(exceptions.lectureId, lectures.id),
                  PERUBAHAN_TAMPIL,
                  between(exceptions.occurrenceDate, rentang.dari, rentang.sampai),
                  sql`${exceptions.speakerIds} && ARRAY(${pemateriDiikuti})`,
                ),
              ),
          ),
        ),
      ),
    )
    .orderBy(asc(lectures.id));

  const hadir = await db
    .select({ kajianId: attendances.lectureId, tanggal: attendances.occurrenceDate })
    .from(attendances)
    .where(
      and(
        eq(attendances.userId, penggunaId),
        between(attendances.occurrenceDate, rentang.dari, rentang.sampai),
      ),
    )
    .orderBy(asc(attendances.occurrenceDate), asc(attendances.lectureId));

  return {
    rentang,
    kajian: await muatKajian(
      db,
      baris.map((b) => ({
        kajian: b.kajian,
        tempat: {
          id: b.tempat.id,
          nama: b.tempat.name,
          jenis: b.tempat.kind,
          lokasi: latLng(b.tempat.location),
          zonaWaktu: b.tempat.timeZone,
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
