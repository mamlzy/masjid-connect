import { ORPCError } from "@orpc/server";
import { lectures, lectureSpeakers, speakers, exceptions, places } from "@workspace/db";
import { pekanDari, tanggalLokal } from "@workspace/jadwal";
import { and, arrayContains, asc, between, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { AMBANG, skorPemateri, tanpaGelar } from "../cari/router.ts";
import { fotoTampil } from "../foto/pemateri.ts";
import {
  HariSchema,
  KajianDenganSesiSchema,
  PemateriRingkasSchema,
  TanggalSchema,
  ZonaWaktuSchema,
} from "../kajian/schema.ts";
import { kajianDenganSesi, ringkasPemateri } from "../kajian/sesi.ts";
import { publik } from "../procedures.ts";
import { KAJIAN_DAN_TEMPAT_TAMPIL, PEMATERI_TAMPIL, PERUBAHAN_TAMPIL, latLng } from "../tampil.ts";
import { tujuanPemateri } from "./tujuan.ts";

export const ProfilPemateriSchema = PemateriRingkasSchema.extend({
  alias: z.array(z.string()),
  /** Link resmi (YouTube, Instagram, ...). */
  link: z.array(z.string()),
  /** Foto yang disetujui Admin; null = tampilkan placeholder sesuai gender. */
  foto: z.string().nullable(),
  /** Tanggal hari ini (WIB, menurut jam konteks). */
  hariIni: TanggalSchema,
  /** Senin sampai Ahad pekan yang diminta. */
  pekan: z.array(z.object({ tanggal: TanggalSchema, hari: HariSchema })),
  /** Kajian yang ia isi dengan Sesi di pekan itu (Perubahan sudah diterapkan), urut Sesi pertama. */
  kajian: z.array(
    KajianDenganSesiSchema.extend({
      tempat: z.object({
        id: z.uuid(),
        nama: z.string(),
        jenis: z.enum(["mosque", "musalla", "building", "open_space"]),
        zonaWaktu: ZonaWaktuSchema,
        lokasi: z.object({ lng: z.number(), lat: z.number() }),
      }),
    }),
  ),
});

const profil = publik
  .input(
    z.object({
      id: z.uuid(),
      /** Tanggal mana pun dalam pekan yang diminta; default hari ini (WIB). */
      tanggal: TanggalSchema.optional(),
    }),
  )
  .output(ProfilPemateriSchema)
  .handler(async ({ input, context }) => {
    // Link lama ke Pemateri yang sudah digabung memberi profil tujuannya (id berbeda).
    const id = await tujuanPemateri(context.db, input.id);
    const [row] = id
      ? await context.db
          .select()
          .from(speakers)
          .where(and(eq(speakers.id, id), PEMATERI_TAMPIL))
      : [];
    if (!row) throw new ORPCError("NOT_FOUND", { message: "Pemateri tidak ditemukan" });

    const hariIni = tanggalLokal(context.clock.now(), "WIB");
    const pekan = pekanDari(input.tanggal ?? hariIni);
    const rentang = { dari: pekan[0]!.tanggal, sampai: pekan[6]!.tanggal };

    // Kajian yang ia isi menurut pola, ditambah Kajian lain yang pekan ini ia isi
    // sebagai Pemateri pengganti.
    const milikSendiri = await context.db
      .select({ kajian: lectures, tempat: places })
      .from(lectureSpeakers)
      .innerJoin(lectures, eq(lectureSpeakers.lectureId, lectures.id))
      .innerJoin(places, eq(lectures.placeId, places.id))
      .where(and(eq(lectureSpeakers.speakerId, row.id), KAJIAN_DAN_TEMPAT_TAMPIL));
    const menggantikan = await context.db
      .selectDistinct({ kajian: lectures, tempat: places })
      .from(exceptions)
      .innerJoin(lectures, eq(exceptions.lectureId, lectures.id))
      .innerJoin(places, eq(lectures.placeId, places.id))
      .where(
        and(
          arrayContains(exceptions.speakerIds, [row.id]),
          between(exceptions.occurrenceDate, rentang.dari, rentang.sampai),
          PERUBAHAN_TAMPIL,
          KAJIAN_DAN_TEMPAT_TAMPIL,
        ),
      );
    const baris = new Map([...milikSendiri, ...menggantikan].map((b) => [b.kajian.id, b]));

    const diaMengisi = (daftar: { id: string }[] | null) => !!daftar?.some((p) => p.id === row.id);
    const dihitung = (
      await kajianDenganSesi(
        context.db,
        [...baris.values()].map((b) => ({
          kajian: b.kajian,
          tempat: { ...latLng(b.tempat.location), zonaWaktu: b.tempat.timeZone },
        })),
        rentang,
      )
    )
      // Sesi yang ia isi, atau yang semestinya ia isi tapi digantikan (tampil dicoret).
      .map((k) => ({
        ...k,
        sesi: k.sesi.filter((s) => diaMengisi(s.pemateri) || diaMengisi(s.pemateriSemula)),
      }))
      .filter((k) => k.sesi.length > 0)
      .toSorted((a, b) => a.sesi[0]!.mulai.localeCompare(b.sesi[0]!.mulai));

    return {
      id: row.id,
      nama: row.name,
      gelar: row.honorific,
      gender: row.gender,
      status: ringkasPemateri(row).status,
      alias: row.aliases,
      link: row.links,
      foto: (await fotoTampil(context.db, context.photoStorage, [row.id])).get(row.id) ?? null,
      hariIni,
      pekan,
      kajian: dihitung.map((k) => {
        const t = baris.get(k.id)!.tempat;
        return {
          ...k,
          tempat: {
            id: t.id,
            nama: t.name,
            jenis: t.kind,
            zonaWaktu: t.timeZone,
            lokasi: latLng(t.location),
          },
        };
      }),
    };
  });

/**
 * Pencarian ringan untuk memilih Pemateri di form Usulan: potongan nama atau alias
 * (tanpa beda huruf besar/kecil), atau skor trigram `cari.gabungan` untuk salah ketik.
 * Pemateri yang sudah digabung dan Usulan akun Ditahan tidak ikut.
 */
const cari = publik
  .input(z.object({ q: z.string().trim().min(1).max(80) }))
  .output(z.array(PemateriRingkasSchema.extend({ alias: z.array(z.string()) })))
  .handler(async ({ input, context }) => {
    const pola = `%${input.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const cocok = sql<boolean>`(${speakers.name} ILIKE ${pola}
      OR EXISTS (SELECT 1 FROM unnest(${speakers.aliases}) a WHERE a ILIKE ${pola}))`;
    const skor = skorPemateri(tanpaGelar(input.q));
    const rows = await context.db
      .select()
      .from(speakers)
      .where(and(PEMATERI_TAMPIL, sql`(${cocok} OR ${skor} >= ${AMBANG})`))
      .orderBy(desc(cocok), desc(skor), asc(speakers.name))
      .limit(10);
    return rows.map((p) => ({ ...ringkasPemateri(p), alias: p.aliases }));
  });

export const pemateriRouter = { profil, cari };
