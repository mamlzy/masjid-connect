import { ORPCError } from "@orpc/server";
import {
  lectures,
  lectureSpeakers,
  speakers,
  places,
  editProposals,
  type ProposedChanges,
  type LectureChanges,
  type PlaceChanges,
  type Tx,
} from "@workspace/db";
import { genderDariGelar } from "@workspace/db/gelar";
import { tanggalLokal } from "@workspace/jadwal";
import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";

import { PemateriBaruSchema, siapkanPemateri, UsulanKajianSchema } from "../kajian/router.ts";
import { butuhLogin, publik } from "../procedures.ts";
import {
  KAJIAN_DAN_TEMPAT_TAMPIL,
  TEMPAT_TAMPIL,
  PEMATERI_TAMPIL_ATAU_DIGABUNG,
} from "../tampil.ts";
import { FasilitasSchema } from "../tempat/router.ts";
import { pakaiJatahUsulan } from "../usulan/batas.ts";
import { zonaWaktuDariKoordinat } from "../zona-waktu.ts";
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
  audiens: z.enum(["general", "women", "men"]).optional(),
  /** Pemateri tetap pengganti (seluruh daftar, urut). */
  pemateri: z
    .array(z.union([z.object({ id: z.uuid() }), z.object({ baru: PemateriBaruSchema })]))
    .max(10, "Maksimal 10 Pemateri")
    .optional(),
});

export const UsulanEditTempatSchema = z.object({
  tempatId: z.uuid(),
  nama: z.string().trim().min(1, "Nama wajib diisi").max(120, "Nama terlalu panjang").optional(),
  jenis: z.enum(["mosque", "musalla", "building", "open_space"]).optional(),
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
  if (status !== "verified") {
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
        .select({ kajian: lectures, zona: places.timeZone })
        .from(lectures)
        .innerJoin(places, eq(lectures.placeId, places.id))
        .where(and(eq(lectures.id, kajianId), KAJIAN_DAN_TEMPAT_TAMPIL));
      if (!row) throw new ORPCError("NOT_FOUND", { message: "Kajian tidak ditemukan" });
      const k = row.kajian;
      wajibTerverifikasi(k.status);

      let nilaiBaru: LectureChanges;
      const pemateriBaru = (kolom.pemateri ?? []).filter((p) => "baru" in p).length;
      if (berhenti) {
        nilaiBaru = { discontinue: true };
      } else {
        if (kolom.pola?.kind === "one_off" && kolom.pola.date < tanggalLokal(sekarang, row.zona)) {
          throw new ORPCError("BAD_REQUEST", { message: "Tanggal sudah lewat" });
        }
        const pemateriSekarang = (
          await tx
            .select({ id: lectureSpeakers.speakerId })
            .from(lectureSpeakers)
            .where(eq(lectureSpeakers.lectureId, k.id))
            .orderBy(asc(lectureSpeakers.position))
        ).map((r) => r.id);
        const pemateriAda = pemateriBaru
          ? null
          : await idPemateriAda(tx, (kolom.pemateri ?? []) as { id: string }[]);
        // Urutan kunci tetap, supaya Usulan Edit yang sama bisa dikenali.
        nilaiBaru = {
          ...(kolom.pola && !sama(kolom.pola, k.pattern) && { pattern: kolom.pola }),
          ...(kolom.waktu && !sama(kolom.waktu, k.timing) && { timing: kolom.waktu }),
          ...(kolom.judul !== undefined && kolom.judul !== k.title && { title: kolom.judul }),
          ...(kolom.tema !== undefined && kolom.tema !== k.topic && { topic: kolom.tema }),
          ...(kolom.audiens && kolom.audiens !== k.audience && { audience: kolom.audiens }),
          ...(kolom.pemateri &&
            (pemateriAda === null || !sama(pemateriAda, pemateriSekarang)) && {
              speakerIds: pemateriAda ?? [],
            }),
        };
        if (!Object.keys(nilaiBaru).length) {
          throw new ORPCError("BAD_REQUEST", { message: TIDAK_BERUBAH });
        }
      }

      if (!pemateriBaru) {
        const ada = await cariYangSama(tx, eq(editProposals.lectureId, k.id), nilaiBaru);
        if (ada) return { hasil: "sudah_ada" as const, usulanEdit: { id: ada } };
      }
      await pakaiJatahUsulan(tx, context.pengguna, sekarang, 1 + pemateriBaru);
      if (!berhenti && pemateriBaru && "speakerIds" in nilaiBaru) {
        nilaiBaru.speakerIds = await siapkanPemateri(tx, kolom.pemateri!, { pengusulId, sekarang });
      }
      const id = await simpan(tx, {
        lectureId: k.id,
        changes: nilaiBaru,
        proposerId: pengusulId,
        createdAt: sekarang,
      });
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
        .from(places)
        .where(and(eq(places.id, tempatId), TEMPAT_TAMPIL));
      if (!t) throw new ORPCError("NOT_FOUND", { message: "Tempat tidak ditemukan" });
      wajibTerverifikasi(t.status);

      const pindah =
        kolom.lokasi &&
        (Math.abs(kolom.lokasi.lat - t.location.y) > 1e-7 ||
          Math.abs(kolom.lokasi.lng - t.location.x) > 1e-7);
      const nilaiBaru: PlaceChanges = {
        ...(kolom.nama !== undefined && kolom.nama !== t.name && { name: kolom.nama }),
        ...(kolom.jenis && kolom.jenis !== t.kind && { kind: kolom.jenis }),
        ...(kolom.alamat !== undefined && kolom.alamat !== t.address && { address: kolom.alamat }),
        ...(pindah && { location: { lng: kolom.lokasi!.lng, lat: kolom.lokasi!.lat } }),
        ...(kolom.fasilitas &&
          !sama(kolom.fasilitas, t.facilities.toSorted()) && { facilities: kolom.fasilitas }),
      };
      if (!Object.keys(nilaiBaru).length) {
        throw new ORPCError("BAD_REQUEST", { message: TIDAK_BERUBAH });
      }

      const ada = await cariYangSama(tx, eq(editProposals.placeId, t.id), nilaiBaru);
      if (ada) return { hasil: "sudah_ada" as const, usulanEdit: { id: ada } };
      await pakaiJatahUsulan(tx, context.pengguna, sekarang, 1);
      const id = await simpan(tx, {
        placeId: t.id,
        changes: nilaiBaru,
        proposerId: context.pengguna.id,
        createdAt: sekarang,
      });
      return { hasil: "dibuat" as const, usulanEdit: { id } };
    });
  });

/** Id Pemateri yang sudah ada (hasil penggabungan diikuti), urut; BAD_REQUEST bila tidak ditemukan. */
async function idPemateriAda(tx: Tx, daftar: { id: string }[]): Promise<string[]> {
  if (!daftar.length) return [];
  const ada = await tx
    .select({ id: speakers.id, digabungKe: speakers.mergedIntoId })
    .from(speakers)
    .where(
      and(
        inArray(
          speakers.id,
          daftar.map((p) => p.id),
        ),
        PEMATERI_TAMPIL_ATAU_DIGABUNG,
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
  nilaiBaru: ProposedChanges,
): Promise<string | null> {
  const [row] = await tx
    .select({ id: editProposals.id })
    .from(editProposals)
    .where(
      and(
        target,
        eq(editProposals.status, "proposed"),
        USULAN_EDIT_TAMPIL,
        sql`${editProposals.changes} = ${JSON.stringify(nilaiBaru)}::jsonb`,
      ),
    )
    .limit(1);
  return row?.id ?? null;
}

async function simpan(tx: Tx, data: typeof editProposals.$inferInsert): Promise<string> {
  const [row] = await tx.insert(editProposals).values(data).returning({ id: editProposals.id });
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
        ? eq(editProposals.lectureId, input.kajianId)
        : or(
            eq(editProposals.placeId, input.tempatId),
            and(
              isNull(editProposals.placeId),
              inArray(
                editProposals.lectureId,
                context.db
                  .select({ id: lectures.id })
                  .from(lectures)
                  .where(eq(lectures.placeId, input.tempatId)),
              ),
            ),
          );
    const rows = await context.db
      .select()
      .from(editProposals)
      .where(and(target, eq(editProposals.status, "proposed"), USULAN_EDIT_TAMPIL))
      .orderBy(asc(editProposals.createdAt), asc(editProposals.id));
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
          dibuatPada: r.createdAt.toISOString(),
        },
      ];
    });
  });

export const usulanEditRouter = { usulkanKajian, usulkanTempat, daftar };
