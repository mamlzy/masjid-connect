import { ORPCError } from "@orpc/server";
import {
  kajian,
  kajianPemateri,
  pemateri,
  tempat,
  usulanEdit,
  type NilaiBaru,
  type NilaiBaruKajian,
  type NilaiBaruTempat,
} from "@workspace/db";
import { genderDariGelar } from "@workspace/db/gelar";
import { tanggalLokal } from "@workspace/jadwal";
import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";

import { PemateriBaruSchema, siapkanPemateri, UsulanKajianSchema } from "../kajian/router.ts";
import type { Tx } from "../konfirmasi/target.ts";
import { zonaWaktuDariKoordinat } from "../osm/zona-waktu.ts";
import { butuhLogin, publik } from "../procedures.ts";
import { KAJIAN_DAN_TEMPAT_TAMPIL, PEMATERI_TAMPIL, TEMPAT_TAMPIL } from "../tampil.ts";
import { FasilitasSchema } from "../tempat/router.ts";
import { pakaiJatahUsulan } from "../usulan/batas.ts";
import { RincianUsulanEditSchema, ringkasUsulanEdit } from "./ringkasan.ts";
import { USULAN_EDIT_TAMPIL } from "./tampil.ts";

const HasilUsulanEditSchema = z.discriminatedUnion("hasil", [
  z.object({ hasil: z.literal("dibuat"), usulanEdit: z.object({ id: z.uuid() }) }),
  /** Usulan Edit yang sama sudah menunggu; tidak ada yang disimpan. Tawarkan Konfirmasi. */
  z.object({ hasil: z.literal("sudah_ada"), usulanEdit: z.object({ id: z.uuid() }) }),
]);

/** Teks opsional; string kosong berarti dikosongkan (null). */
const teksBoleh = (max: number, pesan: string) =>
  z
    .string()
    .trim()
    .max(max, pesan)
    .transform((s) => s || null);

export const UsulanEditKajianSchema = z.object({
  kajianId: z.uuid(),
  /** Kajian ini sudah tidak diadakan lagi (→ Berhenti). Tidak bisa digabung dengan kolom lain. */
  berhenti: z.literal(true).optional(),
  pola: UsulanKajianSchema.shape.pola.optional(),
  waktu: UsulanKajianSchema.shape.waktu.optional(),
  judul: UsulanKajianSchema.shape.judul.optional(),
  tema: teksBoleh(200, "Tema terlalu panjang").optional(),
  audiens: z.enum(["umum", "muslimah", "ikhwan"]).optional(),
  /** Pemateri tetap pengganti (seluruh daftar, urut). */
  pemateri: z
    .array(z.union([z.object({ id: z.uuid() }), z.object({ baru: PemateriBaruSchema })]))
    .max(10, "Maksimal 10 Pemateri")
    .optional(),
});

export const UsulanEditTempatSchema = z.object({
  tempatId: z.uuid(),
  nama: z.string().trim().min(1, "Nama wajib diisi").max(120, "Nama terlalu panjang").optional(),
  jenis: z.enum(["masjid", "musholla", "gedung", "ruang_terbuka"]).optional(),
  /** Alamat atau patokan; string kosong = dikosongkan. */
  alamat: teksBoleh(200, "Patokan terlalu panjang").optional(),
  lokasi: z
    .object({
      lat: z.number().min(-90, "Posisi tidak valid").max(90, "Posisi tidak valid"),
      lng: z.number().min(-180, "Posisi tidak valid").max(180, "Posisi tidak valid"),
    })
    .optional(),
  fasilitas: z
    .array(FasilitasSchema)
    .transform((f) => [...new Set(f)].toSorted())
    .optional(),
});

const TIDAK_BERUBAH = "Tidak ada yang berubah dari data sekarang";

const sama = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Data yang hanya boleh diedit bila sudah Terverifikasi (GLOSSARY: Usulan Edit). */
function wajibTerverifikasi(status: string) {
  if (status !== "terverifikasi") {
    throw new ORPCError("BAD_REQUEST", {
      message: "Usulan Edit hanya untuk data yang sudah Terverifikasi. Beri Konfirmasi saja.",
    });
  }
}

/**
 * Usulkan perubahan permanen pada Kajian Terverifikasi (pindah hari, ganti jam, ganti
 * Pemateri tetap, ubah tema/audiens), atau nyatakan Kajian sudah tidak ada (`berhenti`).
 * Data lama tetap berlaku sampai Usulan Edit ini Terverifikasi. Memakai jatah Usulan harian.
 */
const usulkanKajian = butuhLogin
  .input(UsulanEditKajianSchema)
  .output(HasilUsulanEditSchema)
  .handler(async ({ input, context }) => {
    const sekarang = context.clock.now();
    const pengusulId = context.pengguna.id;
    const { kajianId, berhenti, ...kolom } = input;
    const adaKolom = Object.values(kolom).some((v) => v !== undefined);
    if (berhenti && adaKolom) {
      throw new ORPCError("BAD_REQUEST", {
        message: "Usulan berhenti tidak bisa digabung dengan perubahan lain",
      });
    }
    for (const p of input.pemateri ?? []) {
      if ("baru" in p && !genderDariGelar(p.baru.gelar) && !p.baru.gender) {
        throw new ORPCError("BAD_REQUEST", { message: `Pilih gender untuk ${p.baru.nama}` });
      }
    }

    return context.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ kajian, zona: tempat.zonaWaktu })
        .from(kajian)
        .innerJoin(tempat, eq(kajian.tempatId, tempat.id))
        .where(and(eq(kajian.id, kajianId), KAJIAN_DAN_TEMPAT_TAMPIL));
      if (!row) throw new ORPCError("NOT_FOUND", { message: "Kajian tidak ditemukan" });
      const k = row.kajian;
      wajibTerverifikasi(k.status);

      let nilaiBaru: NilaiBaruKajian;
      const pemateriBaru = (kolom.pemateri ?? []).filter((p) => "baru" in p).length;
      if (berhenti) {
        nilaiBaru = { berhenti: true };
      } else {
        if (
          kolom.pola?.jenis === "sekali" &&
          kolom.pola.tanggal < tanggalLokal(sekarang, row.zona)
        ) {
          throw new ORPCError("BAD_REQUEST", { message: "Tanggal sudah lewat" });
        }
        const pemateriSekarang = (
          await tx
            .select({ id: kajianPemateri.pemateriId })
            .from(kajianPemateri)
            .where(eq(kajianPemateri.kajianId, k.id))
            .orderBy(asc(kajianPemateri.urutan))
        ).map((r) => r.id);
        const pemateriAda = pemateriBaru
          ? null
          : await idPemateriAda(tx, (kolom.pemateri ?? []) as { id: string }[]);
        // Urutan kunci tetap, supaya Usulan Edit yang sama bisa dikenali.
        nilaiBaru = {
          ...(kolom.pola && !sama(kolom.pola, k.pola) && { pola: kolom.pola }),
          ...(kolom.waktu && !sama(kolom.waktu, k.waktu) && { waktu: kolom.waktu }),
          ...(kolom.judul !== undefined && kolom.judul !== k.judul && { judul: kolom.judul }),
          ...(kolom.tema !== undefined && kolom.tema !== k.tema && { tema: kolom.tema }),
          ...(kolom.audiens && kolom.audiens !== k.audiens && { audiens: kolom.audiens }),
          ...(kolom.pemateri &&
            (pemateriAda === null || !sama(pemateriAda, pemateriSekarang)) && {
              pemateri: pemateriAda ?? [],
            }),
        };
        if (!Object.keys(nilaiBaru).length) {
          throw new ORPCError("BAD_REQUEST", { message: TIDAK_BERUBAH });
        }
      }

      if (!pemateriBaru) {
        const ada = await cariYangSama(tx, eq(usulanEdit.kajianId, k.id), nilaiBaru);
        if (ada) return { hasil: "sudah_ada" as const, usulanEdit: { id: ada } };
      }
      await pakaiJatahUsulan(tx, context.pengguna, sekarang, 1 + pemateriBaru);
      if (!berhenti && pemateriBaru && "pemateri" in nilaiBaru) {
        nilaiBaru.pemateri = await siapkanPemateri(tx, kolom.pemateri!, { pengusulId, sekarang });
      }
      const id = await simpan(tx, { kajianId: k.id, nilaiBaru, pengusulId, dibuatPada: sekarang });
      return { hasil: "dibuat" as const, usulanEdit: { id } };
    });
  });

/**
 * Usulkan koreksi Tempat Terverifikasi: nama, jenis, posisi, patokan, atau fasilitas.
 * Untuk Tempat dari OSM, kolom yang dikoreksi tidak ditimpa impor ulang setelah Terverifikasi.
 */
const usulkanTempat = butuhLogin
  .input(UsulanEditTempatSchema)
  .output(HasilUsulanEditSchema)
  .handler(async ({ input, context }) => {
    const sekarang = context.clock.now();
    const { tempatId, ...kolom } = input;
    if (kolom.lokasi && !zonaWaktuDariKoordinat(kolom.lokasi.lat, kolom.lokasi.lng)) {
      throw new ORPCError("BAD_REQUEST", { message: "Titik ini di luar wilayah Indonesia" });
    }

    return context.db.transaction(async (tx) => {
      const [t] = await tx
        .select()
        .from(tempat)
        .where(and(eq(tempat.id, tempatId), TEMPAT_TAMPIL));
      if (!t) throw new ORPCError("NOT_FOUND", { message: "Tempat tidak ditemukan" });
      wajibTerverifikasi(t.status);

      const pindah =
        kolom.lokasi &&
        (Math.abs(kolom.lokasi.lat - t.lokasi.y) > 1e-7 ||
          Math.abs(kolom.lokasi.lng - t.lokasi.x) > 1e-7);
      const nilaiBaru: NilaiBaruTempat = {
        ...(kolom.nama !== undefined && kolom.nama !== t.nama && { nama: kolom.nama }),
        ...(kolom.jenis && kolom.jenis !== t.jenis && { jenis: kolom.jenis }),
        ...(kolom.alamat !== undefined && kolom.alamat !== t.alamat && { alamat: kolom.alamat }),
        ...(pindah && { lokasi: { lng: kolom.lokasi!.lng, lat: kolom.lokasi!.lat } }),
        ...(kolom.fasilitas &&
          !sama(kolom.fasilitas, t.fasilitas.toSorted()) && { fasilitas: kolom.fasilitas }),
      };
      if (!Object.keys(nilaiBaru).length) {
        throw new ORPCError("BAD_REQUEST", { message: TIDAK_BERUBAH });
      }

      const ada = await cariYangSama(tx, eq(usulanEdit.tempatId, t.id), nilaiBaru);
      if (ada) return { hasil: "sudah_ada" as const, usulanEdit: { id: ada } };
      await pakaiJatahUsulan(tx, context.pengguna, sekarang, 1);
      const id = await simpan(tx, {
        tempatId: t.id,
        nilaiBaru,
        pengusulId: context.pengguna.id,
        dibuatPada: sekarang,
      });
      return { hasil: "dibuat" as const, usulanEdit: { id } };
    });
  });

/** Id Pemateri yang sudah ada (hasil penggabungan diikuti), urut; BAD_REQUEST bila tidak ditemukan. */
async function idPemateriAda(tx: Tx, daftar: { id: string }[]): Promise<string[]> {
  if (!daftar.length) return [];
  const ada = await tx
    .select({ id: pemateri.id, digabungKe: pemateri.digabungKe })
    .from(pemateri)
    .where(
      and(
        inArray(
          pemateri.id,
          daftar.map((p) => p.id),
        ),
        PEMATERI_TAMPIL,
      ),
    );
  const tujuan = new Map(ada.map((p) => [p.id, p.digabungKe ?? p.id]));
  return [
    ...new Set(
      daftar.map((p) => {
        const id = tujuan.get(p.id);
        if (!id) throw new ORPCError("BAD_REQUEST", { message: "Pemateri tidak ditemukan" });
        return id;
      }),
    ),
  ];
}

/** Usulan Edit menunggu yang tampil, atas target yang sama, dengan isi yang sama. */
async function cariYangSama(
  tx: Tx,
  target: ReturnType<typeof eq>,
  nilaiBaru: NilaiBaru,
): Promise<string | null> {
  const [row] = await tx
    .select({ id: usulanEdit.id })
    .from(usulanEdit)
    .where(
      and(
        target,
        eq(usulanEdit.status, "usulan"),
        USULAN_EDIT_TAMPIL,
        sql`${usulanEdit.nilaiBaru} = ${JSON.stringify(nilaiBaru)}::jsonb`,
      ),
    )
    .limit(1);
  return row?.id ?? null;
}

async function simpan(tx: Tx, data: typeof usulanEdit.$inferInsert): Promise<string> {
  const [row] = await tx.insert(usulanEdit).values(data).returning({ id: usulanEdit.id });
  return row!.id;
}

export const UsulanEditRingkasSchema = z.object({
  id: z.uuid(),
  target: z.object({ jenis: z.enum(["kajian", "tempat"]), id: z.uuid() }),
  /** Usulan bahwa Kajian sudah tidak ada. */
  berhenti: z.boolean(),
  /** Kolom yang diusulkan berubah: nilai sekarang dan nilai usulan. */
  rincian: z.array(RincianUsulanEditSchema),
  dibuatPada: z.iso.datetime({ offset: true }),
});

/**
 * Usulan Edit yang menunggu Konfirmasi untuk sebuah Tempat (beserta semua Kajian-nya)
 * atau satu Kajian, untuk catatan "ada usulan perubahan: …" di samping data lama.
 */
const daftar = publik
  .input(z.union([z.object({ tempatId: z.uuid() }), z.object({ kajianId: z.uuid() })]))
  .output(z.array(UsulanEditRingkasSchema))
  .handler(async ({ input, context }) => {
    const target =
      "kajianId" in input
        ? eq(usulanEdit.kajianId, input.kajianId)
        : or(
            eq(usulanEdit.tempatId, input.tempatId),
            and(
              isNull(usulanEdit.tempatId),
              inArray(
                usulanEdit.kajianId,
                context.db
                  .select({ id: kajian.id })
                  .from(kajian)
                  .where(eq(kajian.tempatId, input.tempatId)),
              ),
            ),
          );
    const rows = await context.db
      .select()
      .from(usulanEdit)
      .where(and(target, eq(usulanEdit.status, "usulan"), USULAN_EDIT_TAMPIL))
      .orderBy(asc(usulanEdit.dibuatPada), asc(usulanEdit.id));
    const ringkasan = await ringkasUsulanEdit(context.db, rows);
    return rows.flatMap((r) => {
      const ringkas = ringkasan.get(r.id);
      if (!ringkas) return [];
      return [
        {
          id: r.id,
          target: ringkas.target,
          berhenti: ringkas.berhenti,
          rincian: ringkas.rincian,
          dibuatPada: r.dibuatPada.toISOString(),
        },
      ];
    });
  });

export const usulanEditRouter = { usulkanKajian, usulkanTempat, daftar };
