import {
  ikutiPemateri,
  ikutiTempat,
  kajian,
  kajianPemateri,
  kehadiran,
  perubahan,
  tempat,
} from "@workspace/db";
import {
  KELOMPOK_WAKTU,
  kelompokWaktu,
  pekanDari,
  tanggalLokal,
  type KelompokWaktu,
} from "@workspace/jadwal";
import { and, between, eq, exists, inArray, ne, or, sql } from "drizzle-orm";
import { z } from "zod";

import { HariSchema, KajianDenganSesiSchema, SesiSchema, TanggalSchema } from "../kajian/schema.ts";
import { kajianDenganSesi } from "../kajian/sesi.ts";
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

/**
 * Timeline Kajianku sepekan: Sesi dari Tempat yang diikuti, dari Kajian yang Pemateri
 * tetapnya diikuti, dan Sesi yang Pemateri penggantinya diikuti. Tanggal Sesi adalah
 * tanggal lokal Tempat; pekannya dihitung dari hari ini di WIB.
 */
const pekan = butuhLogin
  .input(z.object({ tanggal: TanggalSchema.optional() }))
  .output(KajiankuSchema)
  .handler(async ({ input, context }) => {
    const sekarang = context.clock.now();
    const penggunaId = context.pengguna.id;
    const hariIni = tanggalLokal(sekarang, "WIB");
    const hariPekan = pekanDari(input.tanggal ?? hariIni);
    const rentang = { dari: hariPekan[0]!.tanggal, sampai: hariPekan[6]!.tanggal };

    const pemateriDiikuti = context.db
      .select({ id: ikutiPemateri.pemateriId })
      .from(ikutiPemateri)
      .where(eq(ikutiPemateri.penggunaId, penggunaId));
    const tempatDiikuti = context.db
      .select({ id: ikutiTempat.tempatId })
      .from(ikutiTempat)
      .where(eq(ikutiTempat.penggunaId, penggunaId));

    const baris = await context.db
      .select({ kajian, tempat })
      .from(kajian)
      .innerJoin(tempat, eq(kajian.tempatId, tempat.id))
      .where(
        and(
          KAJIAN_DAN_TEMPAT_TAMPIL,
          or(
            inArray(kajian.tempatId, tempatDiikuti),
            exists(
              context.db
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
              context.db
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
      );

    const idPemateri = new Set((await pemateriDiikuti).map((r) => r.id));
    const idTempat = new Set((await tempatDiikuti).map((r) => r.id));
    const tempatById = new Map(baris.map((b) => [b.tempat.id, b.tempat]));

    const lengkap = await kajianDenganSesi(
      context.db,
      baris.map((b) => ({
        kajian: b.kajian,
        tempat: { lng: b.tempat.lokasi.x, lat: b.tempat.lokasi.y, zonaWaktu: b.tempat.zonaWaktu },
      })),
      rentang,
    );
    const tempatKajian = new Map(baris.map((b) => [b.kajian.id, b.kajian.tempatId]));

    const hadir = new Set(
      (
        await context.db
          .select({ kajianId: kehadiran.kajianId, tanggal: kehadiran.tanggal })
          .from(kehadiran)
          .where(
            and(
              eq(kehadiran.penggunaId, penggunaId),
              between(kehadiran.tanggal, rentang.dari, rentang.sampai),
            ),
          )
      ).map((k) => `${k.kajianId}|${k.tanggal}`),
    );

    const semua = lengkap.flatMap(({ sesi, ...k }) => {
      const t = tempatById.get(tempatKajian.get(k.id)!)!;
      const lokasi = { lng: t.lokasi.x, lat: t.lokasi.y };
      const tempatDiikutiIni = idTempat.has(t.id);
      const pemateriTetapDiikuti = k.pemateri.some((p) => idPemateri.has(p.id));
      return sesi
        .filter(
          (s) =>
            tempatDiikutiIni ||
            pemateriTetapDiikuti ||
            s.pemateri.some((p) => idPemateri.has(p.id)),
        )
        .map((s) => ({
          waktu: kelompokWaktu({ ...lokasi, zonaWaktu: t.zonaWaktu }, s.tanggal, s.jamMulai),
          item: {
            kajian: k,
            tempat: { id: t.id, nama: t.nama, jenis: t.jenis, lokasi, zonaWaktu: t.zonaWaktu },
            sesi: s,
            hadir: hadir.has(`${k.id}|${s.tanggal}`),
          },
        }));
    });
    const urut = semua.toSorted((a, b) => a.item.sesi.mulai.localeCompare(b.item.sesi.mulai));

    return {
      hariIni,
      sekarang: sekarang.toISOString(),
      hari: hariPekan.map(({ tanggal, hari }) => ({
        tanggal,
        hari,
        kelompok: KELOMPOK_WAKTU.flatMap((waktu) => {
          const sesi = urut
            .filter((x) => x.item.sesi.tanggal === tanggal && x.waktu === waktu)
            .map((x) => x.item);
          return sesi.length ? [{ waktu, sesi }] : [];
        }),
      })),
    };
  });

export const kajiankuRouter = { pekan };
