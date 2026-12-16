import { ORPCError } from "@orpc/server";
import { lectures, attendances, places } from "@workspace/db";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";

import { TanggalSchema } from "../kajian/schema.ts";
import { kajianDenganSesi } from "../kajian/sesi.ts";
import { butuhLogin } from "../procedures.ts";
import { KAJIAN_DAN_TEMPAT_TAMPIL } from "../tampil.ts";

const SesiInputSchema = z.object({
  kajianId: z.uuid(),
  /** Tanggal Sesi, lokal Tempat. */
  tanggal: TanggalSchema,
});

const StatusHadirSchema = z.object({ hadir: z.boolean() });

/**
 * Catat Kehadiran di satu Sesi. Hanya untuk Sesi yang sedang atau sudah berlangsung
 * menurut jam konteks, dan tidak untuk Sesi yang libur. Mencatat dua kali tidak apa-apa.
 */
const catat = butuhLogin
  .input(SesiInputSchema)
  .output(StatusHadirSchema)
  .handler(async ({ input, context }) => {
    const [baris] = await context.db
      .select({ kajian: lectures, tempat: places })
      .from(lectures)
      .innerJoin(places, eq(lectures.placeId, places.id))
      .where(and(eq(lectures.id, input.kajianId), KAJIAN_DAN_TEMPAT_TAMPIL));
    if (!baris) throw new ORPCError("NOT_FOUND", { message: "Kajian tidak ditemukan" });

    const [lengkap] = await kajianDenganSesi(
      context.db,
      [
        {
          kajian: baris.kajian,
          tempat: {
            lng: baris.tempat.location.x,
            lat: baris.tempat.location.y,
            zonaWaktu: baris.tempat.timeZone,
          },
        },
      ],
      { dari: input.tanggal, sampai: input.tanggal },
    );
    const sesi = lengkap?.sesi[0];
    if (!sesi) throw new ORPCError("BAD_REQUEST", { message: "Tidak ada Sesi pada tanggal itu" });
    if (sesi.libur) throw new ORPCError("BAD_REQUEST", { message: "Sesi ini libur" });

    const sekarang = context.clock.now();
    if (new Date(sesi.mulai) > sekarang) {
      throw new ORPCError("BAD_REQUEST", { message: "Sesi belum dimulai" });
    }

    await context.db
      .insert(attendances)
      .values({
        userId: context.pengguna.id,
        lectureId: input.kajianId,
        occurrenceDate: input.tanggal,
        createdAt: sekarang,
      })
      .onConflictDoNothing();
    return { hadir: true };
  });

/** Batalkan Kehadiran milik sendiri. Tidak error bila memang belum tercatat. */
const batal = butuhLogin
  .input(SesiInputSchema)
  .output(StatusHadirSchema)
  .handler(async ({ input, context }) => {
    await context.db
      .delete(attendances)
      .where(
        and(
          eq(attendances.userId, context.pengguna.id),
          eq(attendances.lectureId, input.kajianId),
          eq(attendances.occurrenceDate, input.tanggal),
        ),
      );
    return { hadir: false };
  });

/** Riwayat Kehadiran Pengguna yang sedang login, Sesi terbaru dulu. Privat. */
const riwayat = butuhLogin
  .output(
    z.array(
      z.object({
        tanggal: TanggalSchema,
        kajian: z.object({ id: z.uuid(), judul: z.string() }),
        tempat: z.object({ id: z.uuid(), nama: z.string() }),
        dicatatPada: z.iso.datetime(),
      }),
    ),
  )
  .handler(async ({ context }) => {
    const baris = await context.db
      .select({
        tanggal: attendances.occurrenceDate,
        dicatatPada: attendances.createdAt,
        kajianId: lectures.id,
        judul: lectures.title,
        tempatId: places.id,
        nama: places.name,
      })
      .from(attendances)
      .innerJoin(lectures, eq(attendances.lectureId, lectures.id))
      .innerJoin(places, eq(lectures.placeId, places.id))
      .where(eq(attendances.userId, context.pengguna.id))
      .orderBy(desc(attendances.occurrenceDate), desc(attendances.createdAt));
    return baris.map((b) => ({
      tanggal: b.tanggal,
      kajian: { id: b.kajianId, judul: b.judul },
      tempat: { id: b.tempatId, nama: b.nama },
      dicatatPada: b.dicatatPada.toISOString(),
    }));
  });

export const kehadiranRouter = { catat, batal, riwayat };
