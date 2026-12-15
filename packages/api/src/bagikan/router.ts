import { createHash } from "node:crypto";

import { ORPCError } from "@orpc/server";
import { kajian, tempat } from "@workspace/db";
import { tambahHari, tanggalLokal } from "@workspace/jadwal";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";

import { KajianDenganSesiSchema, TanggalSchema } from "../kajian/schema.ts";
import { kajianDenganSesi } from "../kajian/sesi.ts";
import { publik } from "../procedures.ts";
import { KAJIAN_DAN_TEMPAT_TAMPIL, KAJIAN_TAMPIL, TEMPAT_TAMPIL } from "../tampil.ts";
import { TempatSchema } from "../tempat/router.ts";
import { NAMA_JENIS_TEMPAT, namaPemateri, teksJadwal } from "./teks.ts";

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
        status: z.enum(["usulan", "terverifikasi"]),
      }),
      /** Tanggal hari ini di Tempat (menurut jam konteks). */
      hariIni: TanggalSchema,
      og: OgSchema,
    }),
  )
  .handler(async ({ input, context }) => {
    const [baris] = await context.db
      .select({ kajian, tempat })
      .from(kajian)
      .innerJoin(tempat, eq(kajian.tempatId, tempat.id))
      .where(and(eq(kajian.id, input.id), KAJIAN_DAN_TEMPAT_TAMPIL));
    if (!baris) throw kajianTidakAda();
    const { kajian: k, tempat: t } = baris;

    const lokasi = { lng: t.lokasi.x, lat: t.lokasi.y };
    const hariIni = tanggalLokal(context.clock.now(), t.zonaWaktu);
    const muat = (dari: string, sampai: string) =>
      kajianDenganSesi(context.db, [{ kajian: k, tempat: { ...lokasi, zonaWaktu: t.zonaWaktu } }], {
        dari,
        sampai,
      });

    let [detail] =
      k.pola.jenis === "sekali"
        ? await muat(k.pola.tanggal, k.pola.tanggal)
        : await muat(hariIni, tambahHari(hariIni, HARI_KE_DEPAN - 1));
    if (!detail && k.pola.jenis !== "sekali") {
      // Pekan ke-5 bisa jarang: tampilkan Sesi berikutnya saja.
      const [jauh] = await muat(hariIni, tambahHari(hariIni, 400));
      detail = jauh && { ...jauh, sesi: jauh.sesi.slice(0, 1) };
    }
    if (!detail) throw kajianTidakAda();

    const pemateri = detail.pemateri.map(namaPemateri).join(", ");
    const jadwal = teksJadwal(k.pola, k.waktu, t.zonaWaktu);
    const kartu: KartuOg = {
      label: k.jenis === "rutin" ? "Kajian Rutin" : "Kajian",
      judul: k.judul,
      subjudul: pemateri || k.tema,
      baris: [jadwal],
      tempat: t.nama,
      alamat: t.alamat,
      terverifikasi: k.status === "terverifikasi",
    };

    return {
      kajian: detail,
      tempat: {
        id: t.id,
        jenis: t.jenis,
        nama: t.nama,
        alamat: t.alamat,
        lokasi,
        zonaWaktu: t.zonaWaktu,
        status: t.status === "terverifikasi" ? "terverifikasi" : "usulan",
      },
      hariIni,
      og: og(
        kartu,
        pemateri ? `${k.judul} · ${pemateri}` : k.judul,
        [jadwal, [t.nama, t.alamat].filter(Boolean).join(", ")].join(" · "),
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
      .from(tempat)
      .where(and(eq(tempat.id, input.id), TEMPAT_TAMPIL));
    if (!t) throw new ORPCError("NOT_FOUND", { message: "Tempat tidak ditemukan" });

    const hariIni = tanggalLokal(context.clock.now(), t.zonaWaktu);
    const daftar = (
      await context.db
        .select()
        .from(kajian)
        .where(and(eq(kajian.tempatId, t.id), KAJIAN_TAMPIL))
        .orderBy(asc(kajian.judul), asc(kajian.id))
    )
      // Kajian Sekali yang sudah lewat tidak ikut.
      .filter((k) => k.pola.jenis !== "sekali" || k.pola.tanggal >= hariIni)
      .toSorted(
        (a, b) => Number(b.status === "terverifikasi") - Number(a.status === "terverifikasi"),
      );

    const baris = daftar.map((k) => `${k.judul} · ${teksJadwal(k.pola, k.waktu, t.zonaWaktu)}`);
    const kartu: KartuOg = {
      label: NAMA_JENIS_TEMPAT[t.jenis],
      judul: t.nama,
      subjudul: t.alamat,
      baris:
        baris.length > BARIS_TEMPAT
          ? [...baris.slice(0, BARIS_TEMPAT - 1), `+${baris.length - BARIS_TEMPAT + 1} kajian lain`]
          : baris,
      tempat: t.nama,
      alamat: t.alamat,
      terverifikasi: t.status === "terverifikasi",
    };
    const deskripsi = daftar.length
      ? [`${daftar.length} kajian`, t.alamat].filter(Boolean).join(" · ")
      : "Jadwal sholat dan kajian";
    return { og: og(kartu, `${t.nama} · Jadwal kajian`, deskripsi) };
  });

export const bagikanRouter = { kajian: kajianProcedure, tempat: tempatProcedure };
