import { ORPCError } from "@orpc/server";
import { lectures, exceptions, places, type Db, type Tx } from "@workspace/db";
import { genderDariGelar } from "@workspace/db/gelar";
import { BATAS_HARI_PERUBAHAN, sesiBisaDiubah } from "@workspace/jadwal";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { PemateriBaruSchema, siapkanPemateri } from "../kajian/router.ts";
import { SUMBER_DITOLAK } from "../konfirmasi/target.ts";
import { butuhLogin } from "../procedures.ts";
import { KAJIAN_DAN_TEMPAT_TAMPIL, PERUBAHAN_TAMPIL, latLng } from "../tampil.ts";
import { pakaiJatahUsulan } from "../usulan/batas.ts";
import { kabarkanPerubahan } from "./kabar.ts";

const Dasar = {
  kajianId: z.uuid(),
  /** Tanggal Sesi, lokal Tempat. */
  tanggal: z.iso.date({ error: "Tanggal tidak valid" }),
};

export const IsianPerubahanSchema = z.discriminatedUnion("jenis", [
  z.object({ ...Dasar, jenis: z.literal("cancelled") }),
  z.object({
    ...Dasar,
    jenis: z.literal("speaker_changed"),
    /** Pemateri pengganti yang sudah ada (`id`) atau Usulan Pemateri baru (`baru`), urut. */
    pemateri: z
      .array(z.union([z.object({ id: z.uuid() }), z.object({ baru: PemateriBaruSchema })]))
      .min(1, "Pilih minimal satu Pemateri pengganti")
      .max(10, "Maksimal 10 Pemateri"),
  }),
  z.object({
    ...Dasar,
    jenis: z.literal("time_changed"),
    jam: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Jam tidak valid"),
  }),
]);
export type IsianPerubahan = z.infer<typeof IsianPerubahanSchema>;

const PESAN_SESI = {
  sudah_lewat: "Sesi ini sudah lewat",
  terlalu_jauh: `Perubahan hanya bisa dicatat untuk Sesi dalam ${BATAS_HARI_PERUBAHAN} hari ke depan`,
  tidak_ada_sesi: "Tidak ada Sesi pada tanggal ini",
} as const;

const PESAN_BELUM_TEPERCAYA = "Perubahan bisa dicatat setelah minimal satu Usulanmu Terverifikasi";

/**
 * Catat Perubahan untuk satu Sesi (libur, ganti Pemateri, ganti jam). Hanya untuk Pengguna
 * dengan ≥1 Usulan Terverifikasi, dan Sesi yang belum mulai dalam 30 hari ke depan.
 * Perubahan langsung tampil sebagai info jamaah (status Usulan), lalu dikonfirmasi seperti
 * Usulan lain dan masuk antrean Admin. Memakai jatah Usulan harian.
 */
const catat = butuhLogin
  .input(IsianPerubahanSchema)
  .output(
    z.discriminatedUnion("hasil", [
      z.object({ hasil: z.literal("dicatat"), perubahan: z.object({ id: z.uuid() }) }),
      /** Perubahan yang sama sudah tercatat; tidak ada yang disimpan. Tawarkan Konfirmasi. */
      z.object({ hasil: z.literal("sudah_ada"), perubahan: z.object({ id: z.uuid() }) }),
    ]),
  )
  .handler(async ({ input, context }) => {
    const sekarang = context.clock.now();
    const pengusulId = context.pengguna.id;

    if (!(await punyaUsulanTerverifikasi(context.db, pengusulId))) {
      throw new ORPCError("FORBIDDEN", { message: PESAN_BELUM_TEPERCAYA });
    }
    if (input.jenis === "speaker_changed") {
      for (const p of input.pemateri) {
        if ("baru" in p && !genderDariGelar(p.baru.gelar) && !p.baru.gender) {
          throw new ORPCError("BAD_REQUEST", { message: `Pilih gender untuk ${p.baru.nama}` });
        }
      }
    }

    return context.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ kajian: lectures, lokasi: places.location, zonaWaktu: places.timeZone })
        .from(lectures)
        .innerJoin(places, eq(lectures.placeId, places.id))
        .where(and(eq(lectures.id, input.kajianId), KAJIAN_DAN_TEMPAT_TAMPIL));
      if (!row) throw new ORPCError("NOT_FOUND", { message: "Kajian tidak ditemukan" });

      const cek = sesiBisaDiubah({
        kajian: { pola: row.kajian.pattern, waktu: row.kajian.timing, pemateri: [] },
        tempat: { ...latLng(row.lokasi), zonaWaktu: row.zonaWaktu },
        tanggal: input.tanggal,
        sekarang,
      });
      if (cek.hasil !== "boleh") {
        throw new ORPCError("BAD_REQUEST", { message: PESAN_SESI[cek.hasil] });
      }
      if (
        input.jenis === "time_changed" &&
        !cek.sesi.perkiraan &&
        cek.sesi.jamMulai === input.jam
      ) {
        throw new ORPCError("BAD_REQUEST", { message: "Jam baru sama dengan jadwal biasanya" });
      }

      const sama = await cariPerubahanSama(tx, input);
      if (sama) return { hasil: "sudah_ada" as const, perubahan: { id: sama } };

      const pemateriBaru =
        input.jenis === "speaker_changed" ? input.pemateri.filter((p) => "baru" in p).length : 0;
      await pakaiJatahUsulan(tx, context.pengguna, sekarang, 1 + pemateriBaru);

      const [baru] = await tx
        .insert(exceptions)
        .values({
          lectureId: input.kajianId,
          occurrenceDate: input.tanggal,
          kind: input.jenis,
          speakerIds:
            input.jenis === "speaker_changed"
              ? await siapkanPemateri(tx, input.pemateri, { pengusulId, sekarang })
              : null,
          time: input.jenis === "time_changed" ? input.jam : null,
          status: "proposed",
          proposerId: pengusulId,
          createdAt: sekarang,
        })
        .returning({ id: exceptions.id });
      await kabarkanPerubahan(tx, { jenis: "dicatat", perubahanId: baru!.id });
      return { hasil: "dicatat" as const, perubahan: { id: baru!.id } };
    });
  });

/** Untuk form: apakah Pengguna ini sudah boleh mencatat Perubahan. */
const bolehCatat = butuhLogin
  .output(z.object({ boleh: z.boolean(), alasan: z.string().nullable() }))
  .handler(async ({ context }) => {
    const boleh = await punyaUsulanTerverifikasi(context.db, context.pengguna.id);
    return { boleh, alasan: boleh ? null : PESAN_BELUM_TEPERCAYA };
  });

/** Pengguna punya ≥1 Usulan Terverifikasi, jenis apa pun (Kajian, Tempat, Perubahan, Pemateri). */
async function punyaUsulanTerverifikasi(db: Db, penggunaId: string): Promise<boolean> {
  for (const t of SUMBER_DITOLAK) {
    const [ada] = await db
      .select({ id: t.id })
      .from(t)
      .where(and(eq(t.proposerId, penggunaId), eq(t.status, "verified")))
      .limit(1);
    if (ada) return true;
  }
  return false;
}

/**
 * Perubahan tampil yang isinya sama persis (Sesi, jenis, Pemateri/jam). Ganti Pemateri
 * dengan Pemateri baru tidak pernah dianggap sama.
 */
async function cariPerubahanSama(tx: Tx, input: IsianPerubahan): Promise<string | null> {
  const ada = await tx
    .select({ id: exceptions.id, pemateri: exceptions.speakerIds, jam: exceptions.time })
    .from(exceptions)
    .where(
      and(
        eq(exceptions.lectureId, input.kajianId),
        eq(exceptions.occurrenceDate, input.tanggal),
        eq(exceptions.kind, input.jenis),
        PERUBAHAN_TAMPIL,
      ),
    );
  const cocok = ada.find((p) => {
    switch (input.jenis) {
      case "cancelled":
        return true;
      case "time_changed":
        return p.jam === input.jam;
      case "speaker_changed": {
        const ids = input.pemateri.map((x) => ("id" in x ? x.id : null));
        return ids.every(Boolean) && ids.join() === (p.pemateri ?? []).join();
      }
    }
  });
  return cocok?.id ?? null;
}

export const perubahanRouter = { catat, bolehCatat };
