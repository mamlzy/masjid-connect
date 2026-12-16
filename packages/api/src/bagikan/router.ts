import { createHash } from "node:crypto";

import { ORPCError } from "@orpc/server";
import { lectures, places } from "@workspace/db";
import { PLACE_KIND_LABEL } from "@workspace/db/label";
import { tambahHari, tanggalLokal } from "@workspace/jadwal";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";

import { KajianDenganSesiSchema, TanggalSchema, StatusTampilSchema } from "../kajian/schema.ts";
import { kajianDenganSesi } from "../kajian/sesi.ts";
import { publik } from "../procedures.ts";
import {
  KAJIAN_DAN_TEMPAT_TAMPIL,
  KAJIAN_TAMPIL,
  TEMPAT_TAMPIL,
  statusTampil,
  latLng,
} from "../tampil.ts";
import { TempatSchema } from "../tempat/router.ts";
import { namaPemateri, teksJadwal } from "./teks.ts";

/** Isi gambar preview share (digambar oleh API server, lihat apps/api/src/og). */
export const KartuOgSchema = z.object({
  /** "Kajian Rutin", "Kajian", atau jenis Tempat. */
  label: z.string(),
  judul: z.string(),
  /** Pemateri (kartu Kajian) atau alamat (kartu Tempat). */
  subjudul: z.string().nullable(),
  /** Baris jadwal. */
  baris: z.array(z.string()),
  tempat: z.string(),
  alamat: z.string().nullable(),
  terverifikasi: z.boolean(),
});
export type KartuOg = z.infer<typeof KartuOgSchema>;

export const OgSchema = z.object({
  /** og:title. */
  judul: z.string(),
  /** og:description. */
  deskripsi: z.string(),
  /** Hash isi kartu: berubah saat datanya berubah, jadi dipakai untuk cache gambar. */
  versi: z.string(),
  kartu: KartuOgSchema,
});

function og(kartu: KartuOg, judul: string, deskripsi: string) {
  const versi = createHash("sha256").update(JSON.stringify(kartu)).digest("hex").slice(0, 16);
  return { judul, deskripsi, versi, kartu };
}

const kajianTidakAda = () => new ORPCError("NOT_FOUND", { message: "Kajian tidak ditemukan" });

/** Rentang Sesi yang ditampilkan di halaman Kajian: empat pekan ke depan. */
const HARI_KE_DEPAN = 28;

const kajianProcedure = publik
  .input(z.object({ id: z.uuid() }))
  .output(
    z.object({
      kajian: KajianDenganSesiSchema,
      tempat: TempatSchema.omit({ osm: true, referensiCommons: true }).extend({
        status: StatusTampilSchema,
      }),
      /** Tanggal hari ini di Tempat (menurut jam konteks). */
      hariIni: TanggalSchema,
      og: OgSchema,
    }),
  )
  .handler(async ({ input, context }) => {
    const [baris] = await context.db
      .select({ kajian: lectures, tempat: places })
      .from(lectures)
      .innerJoin(places, eq(lectures.placeId, places.id))
      .where(and(eq(lectures.id, input.id), KAJIAN_DAN_TEMPAT_TAMPIL));
    if (!baris) throw kajianTidakAda();
    const { kajian: k, tempat: t } = baris;

    const lokasi = latLng(t.location);
    const hariIni = tanggalLokal(context.clock.now(), t.timeZone);
    const muat = (dari: string, sampai: string) =>
      kajianDenganSesi(context.db, [{ kajian: k, tempat: { ...lokasi, zonaWaktu: t.timeZone } }], {
        dari,
        sampai,
      });

    let [detail] =
      k.pattern.kind === "one_off"
        ? await muat(k.pattern.date, k.pattern.date)
        : await muat(hariIni, tambahHari(hariIni, HARI_KE_DEPAN - 1));
    if (!detail && k.pattern.kind !== "one_off") {
      // Pekan ke-5 bisa jarang: tampilkan Sesi berikutnya saja.
      const [jauh] = await muat(hariIni, tambahHari(hariIni, 400));
      detail = jauh && { ...jauh, sesi: jauh.sesi.slice(0, 1) };
    }
    if (!detail) throw kajianTidakAda();

    const pemateri = detail.pemateri
      .map((p) => namaPemateri({ honorific: p.gelar, name: p.nama }))
      .join(", ");
    const jadwal = teksJadwal(k.pattern, k.timing, t.timeZone);
    const kartu: KartuOg = {
      label: k.kind === "recurring" ? "Kajian Rutin" : "Kajian",
      judul: k.title,
      subjudul: pemateri || k.topic,
      baris: [jadwal],
      tempat: t.name,
      alamat: t.address,
      terverifikasi: k.status === "verified",
    };

    return {
      kajian: detail,
      tempat: {
        id: t.id,
        jenis: t.kind,
        nama: t.name,
        alamat: t.address,
        lokasi,
        zonaWaktu: t.timeZone,
        status: statusTampil(t.status),
      },
      hariIni,
      og: og(
        kartu,
        pemateri ? `${k.title} · ${pemateri}` : k.title,
        [jadwal, [t.name, t.address].filter(Boolean).join(", ")].join(" · "),
      ),
    };
  });

/** Baris jadwal di kartu Tempat. Lebih dari ini diringkas jadi "+N kajian lain". */
const BARIS_TEMPAT = 3;

const tempatProcedure = publik
  .input(z.object({ id: z.uuid() }))
  .output(z.object({ og: OgSchema }))
  .handler(async ({ input, context }) => {
    const [t] = await context.db
      .select()
      .from(places)
      .where(and(eq(places.id, input.id), TEMPAT_TAMPIL));
    if (!t) throw new ORPCError("NOT_FOUND", { message: "Tempat tidak ditemukan" });

    const hariIni = tanggalLokal(context.clock.now(), t.timeZone);
    const daftar = (
      await context.db
        .select()
        .from(lectures)
        .where(and(eq(lectures.placeId, t.id), KAJIAN_TAMPIL))
        .orderBy(asc(lectures.title), asc(lectures.id))
    )
      // Kajian Sekali yang sudah lewat tidak ikut.
      .filter((k) => k.pattern.kind !== "one_off" || k.pattern.date >= hariIni)
      .toSorted((a, b) => Number(b.status === "verified") - Number(a.status === "verified"));

    const baris = daftar.map((k) => `${k.title} · ${teksJadwal(k.pattern, k.timing, t.timeZone)}`);
    const kartu: KartuOg = {
      label: PLACE_KIND_LABEL[t.kind],
      judul: t.name,
      subjudul: t.address,
      baris:
        baris.length > BARIS_TEMPAT
          ? [...baris.slice(0, BARIS_TEMPAT - 1), `+${baris.length - BARIS_TEMPAT + 1} kajian lain`]
          : baris,
      tempat: t.name,
      alamat: t.address,
      terverifikasi: t.status === "verified",
    };
    const deskripsi = daftar.length
      ? [`${daftar.length} kajian`, t.address].filter(Boolean).join(" · ")
      : "Jadwal sholat dan kajian";
    return { og: og(kartu, `${t.name} · Jadwal kajian`, deskripsi) };
  });

export const bagikanRouter = { kajian: kajianProcedure, tempat: tempatProcedure };
