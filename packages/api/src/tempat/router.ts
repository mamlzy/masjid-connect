import { ORPCError } from "@orpc/server";
import { lectures, lectureSpeakers, speakers, places } from "@workspace/db";
import { jadwalSholat, pekanDari, SHOLAT, sholatBerikutnya, tanggalLokal } from "@workspace/jadwal";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";

import { jumlahPengikutTempat } from "../ikuti/router.ts";
import {
  HariSchema,
  JamSchema,
  KajianDenganSesiSchema,
  NamaSholatSchema,
  PemateriRingkasSchema,
  TanggalSchema,
  ZonaWaktuSchema,
  StatusTampilSchema,
} from "../kajian/schema.ts";
import { kajianDenganSesi, ringkasPemateri } from "../kajian/sesi.ts";
import { publik } from "../procedures.ts";
import { KAJIAN_TAMPIL, PEMATERI_TAMPIL, TEMPAT_TAMPIL, statusTampil, latLng } from "../tampil.ts";
import { usulanTempatRouter } from "./usulan.ts";

export const TipeOsmSchema = z.enum(["node", "way", "relation"]);

export const TempatSchema = z.object({
  id: z.uuid(),
  jenis: z.enum(["mosque", "musalla", "building", "open_space"]),
  nama: z.string(),
  alamat: z.string().nullable(),
  lokasi: z.object({ lng: z.number(), lat: z.number() }),
  zonaWaktu: ZonaWaktuSchema,
  status: z.enum(["proposed", "verified", "rejected"]),
  /** Asal OpenStreetMap, untuk Tempat hasil impor. */
  osm: z.object({ tipe: TipeOsmSchema, id: z.number().int() }).nullable(),
  /** Tag `wikimedia_commons` (File:… atau Category:…), sumber Foto Arsip. */
  referensiCommons: z.string().nullable(),
});

export type Tempat = z.infer<typeof TempatSchema>;

export const FasilitasSchema = z.enum([
  "motorcycle_parking",
  "car_parking",
  "womens_area",
  "air_conditioning",
  "ablution_area",
]);

export const DetailTempatSchema = TempatSchema.extend({
  status: StatusTampilSchema,
  /** Kosong berarti belum ada info fasilitas. */
  fasilitas: z.array(FasilitasSchema),
  /** Jumlah Pengguna yang mengikuti Tempat ini. */
  jumlahPengikut: z.number().int(),
  /** Tanggal hari ini di Tempat (menurut jam konteks). */
  hariIni: TanggalSchema,
  /** Senin sampai Ahad pekan yang diminta. */
  pekan: z.array(z.object({ tanggal: TanggalSchema, hari: HariSchema })),
  /** Kajian yang punya Sesi di pekan itu, beserta Sesi-nya (Perubahan sudah diterapkan). */
  kajian: z.array(KajianDenganSesiSchema),
  /** Pemateri semua Kajian yang tampil di Tempat ini (bukan hanya pekan ini), urut nama. */
  pemateri: z.array(PemateriRingkasSchema),
  sholat: z.object({
    /** Jadwal sholat hari ini di lokasi Tempat, Subuh sampai Isya. */
    hariIni: z.array(z.object({ sholat: NamaSholatSchema, jam: JamSchema })),
    /** Sholat pertama setelah jam konteks (selepas Isya: Subuh esok). */
    berikutnya: z.object({ sholat: NamaSholatSchema, tanggal: TanggalSchema, jam: JamSchema }),
  }),
});

const detail = publik
  .input(
    z.object({
      id: z.uuid(),
      /** Tanggal mana pun dalam pekan yang diminta; default hari ini di Tempat. */
      tanggal: TanggalSchema.optional(),
    }),
  )
  .output(DetailTempatSchema)
  .handler(async ({ input, context }) => {
    // Tempat Ditolak (atau Usulan akun Ditahan) disembunyikan dari publik.
    const [row] = await context.db
      .select()
      .from(places)
      .where(and(eq(places.id, input.id), TEMPAT_TAMPIL));
    if (!row) throw new ORPCError("NOT_FOUND", { message: "Tempat tidak ditemukan" });

    const lokasi = latLng(row.location);
    const jadwalTempat = { ...lokasi, zonaWaktu: row.timeZone };
    const hariIni = tanggalLokal(context.clock.now(), row.timeZone);
    const pekan = pekanDari(input.tanggal ?? hariIni);

    const barisKajian = await context.db
      .select()
      .from(lectures)
      .where(and(eq(lectures.placeId, row.id), KAJIAN_TAMPIL));

    const pemateriDiSini = await context.db
      .selectDistinct({ pemateri: speakers })
      .from(lectureSpeakers)
      .innerJoin(lectures, eq(lectureSpeakers.lectureId, lectures.id))
      .innerJoin(speakers, eq(lectureSpeakers.speakerId, speakers.id))
      .where(and(eq(lectures.placeId, row.id), KAJIAN_TAMPIL, PEMATERI_TAMPIL))
      .orderBy(asc(speakers.name), asc(speakers.id));

    const sholatHariIni = jadwalSholat(jadwalTempat, hariIni);
    const berikutnya = sholatBerikutnya(jadwalTempat, context.clock.now());

    return {
      id: row.id,
      jenis: row.kind,
      nama: row.name,
      alamat: row.address,
      lokasi,
      zonaWaktu: row.timeZone,
      status: statusTampil(row.status),
      osm: asalOsm(row),
      referensiCommons: row.commonsRef,
      fasilitas: row.facilities,
      jumlahPengikut: await jumlahPengikutTempat(context.db, row.id),
      hariIni,
      pekan,
      kajian: await kajianDenganSesi(
        context.db,
        barisKajian.map((k) => ({ kajian: k, tempat: jadwalTempat })),
        { dari: pekan[0]!.tanggal, sampai: pekan[6]!.tanggal },
      ),
      pemateri: pemateriDiSini.map((r) => ringkasPemateri(r.pemateri)),
      sholat: {
        hariIni: SHOLAT.map((s) => ({ sholat: s, jam: sholatHariIni[s].jam })),
        berikutnya: { sholat: berikutnya.sholat, tanggal: berikutnya.tanggal, jam: berikutnya.jam },
      },
    };
  });

function asalOsm(row: typeof places.$inferSelect): Tempat["osm"] {
  return row.osmType && row.osmId !== null ? { tipe: row.osmType, id: row.osmId } : null;
}

/** Tempat hasil impor menurut elemen OSM asalnya (misal dari tautan openstreetmap.org). */
const dariOsm = publik
  .input(z.object({ tipe: TipeOsmSchema, id: z.number().int().positive() }))
  .output(TempatSchema)
  .handler(async ({ input, context }) => {
    const [row] = await context.db
      .select()
      .from(places)
      .where(and(eq(places.osmType, input.tipe), eq(places.osmId, input.id), TEMPAT_TAMPIL));
    if (!row) throw new ORPCError("NOT_FOUND", { message: "Tempat tidak ditemukan" });
    return {
      id: row.id,
      jenis: row.kind,
      nama: row.name,
      alamat: row.address,
      lokasi: latLng(row.location),
      zonaWaktu: row.timeZone,
      status: row.status,
      osm: asalOsm(row),
      referensiCommons: row.commonsRef,
    };
  });

export const tempatRouter = { detail, dariOsm, ...usulanTempatRouter };
