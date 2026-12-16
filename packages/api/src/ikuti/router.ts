import { ORPCError } from "@orpc/server";
import { speakerFollows, placeFollows, speakers, places, type Db } from "@workspace/db";
import { and, asc, count, eq } from "drizzle-orm";
import { z } from "zod";

import { PemateriRingkasSchema, ZonaWaktuSchema, StatusTampilSchema } from "../kajian/schema.ts";
import { ringkasPemateri } from "../kajian/sesi.ts";
import { tujuanPemateri } from "../pemateri/tujuan.ts";
import { butuhLogin } from "../procedures.ts";
import { PEMATERI_TAMPIL, TEMPAT_TAMPIL, statusTampil } from "../tampil.ts";

const TargetSchema = z.object({ jenis: z.enum(["pemateri", "tempat"]), id: z.uuid() });
type Target = z.infer<typeof TargetSchema>;

const StatusIkutiSchema = z.object({ diikuti: z.boolean(), jumlahPengikut: z.number().int() });

export const TempatRingkasSchema = z.object({
  id: z.uuid(),
  jenis: z.enum(["mosque", "musalla", "building", "open_space"]),
  nama: z.string(),
  alamat: z.string().nullable(),
  zonaWaktu: ZonaWaktuSchema,
  status: StatusTampilSchema,
});

/** Jumlah Pengguna yang mengikuti satu Tempat (dipakai juga oleh `tempat.detail`). */
export async function jumlahPengikutTempat(db: Db, tempatId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(placeFollows)
    .where(eq(placeFollows.placeId, tempatId));
  return row?.n ?? 0;
}

async function jumlahPengikut(db: Db, target: Target): Promise<number> {
  if (target.jenis === "tempat") return jumlahPengikutTempat(db, target.id);
  const [row] = await db
    .select({ n: count() })
    .from(speakerFollows)
    .where(eq(speakerFollows.speakerId, target.id));
  return row?.n ?? 0;
}

/**
 * Target yang tampil ke publik, atau null. Pemateri yang sudah digabung diganti tujuannya,
 * jadi Ikuti lewat link lama tetap sampai.
 */
async function targetTampil(db: Db, target: Target): Promise<Target | null> {
  if (target.jenis === "pemateri") {
    const id = await tujuanPemateri(db, target.id);
    return id ? { jenis: "pemateri", id } : null;
  }
  const [row] = await db
    .select({ id: places.id })
    .from(places)
    .where(and(eq(places.id, target.id), TEMPAT_TAMPIL));
  return row ? target : null;
}

/** Ikuti Pemateri atau Tempat. Mengikuti dua kali tidak menambah apa-apa. */
const tambah = butuhLogin
  .input(TargetSchema)
  .output(StatusIkutiSchema)
  .handler(async ({ input: diminta, context }) => {
    const input = await targetTampil(context.db, diminta);
    if (!input) {
      throw new ORPCError("NOT_FOUND", {
        message: diminta.jenis === "tempat" ? "Tempat tidak ditemukan" : "Pemateri tidak ditemukan",
      });
    }
    const penggunaId = context.pengguna.id;
    const dibuatPada = context.clock.now();
    if (input.jenis === "tempat") {
      await context.db
        .insert(placeFollows)
        .values({ userId: penggunaId, placeId: input.id, createdAt: dibuatPada })
        .onConflictDoNothing();
    } else {
      await context.db
        .insert(speakerFollows)
        .values({ userId: penggunaId, speakerId: input.id, createdAt: dibuatPada })
        .onConflictDoNothing();
    }
    return { diikuti: true, jumlahPengikut: await jumlahPengikut(context.db, input) };
  });

/** Berhenti Ikuti. Tidak error bila memang tidak sedang mengikuti. */
const hapus = butuhLogin
  .input(TargetSchema)
  .output(StatusIkutiSchema)
  .handler(async ({ input: diminta, context }) => {
    const input = (await targetTampil(context.db, diminta)) ?? diminta;
    const penggunaId = context.pengguna.id;
    if (input.jenis === "tempat") {
      await context.db
        .delete(placeFollows)
        .where(and(eq(placeFollows.userId, penggunaId), eq(placeFollows.placeId, input.id)));
    } else {
      await context.db
        .delete(speakerFollows)
        .where(and(eq(speakerFollows.userId, penggunaId), eq(speakerFollows.speakerId, input.id)));
    }
    return { diikuti: false, jumlahPengikut: await jumlahPengikut(context.db, input) };
  });

/** Pemateri dan Tempat yang diikuti Pengguna yang sedang login, urut nama. */
const daftar = butuhLogin
  .output(
    z.object({ pemateri: z.array(PemateriRingkasSchema), tempat: z.array(TempatRingkasSchema) }),
  )
  .handler(async ({ context }) => {
    const penggunaId = context.pengguna.id;
    const barisPemateri = await context.db
      .select({ pemateri: speakers })
      .from(speakerFollows)
      .innerJoin(speakers, eq(speakerFollows.speakerId, speakers.id))
      .where(and(eq(speakerFollows.userId, penggunaId), PEMATERI_TAMPIL))
      .orderBy(asc(speakers.name), asc(speakers.id));
    const barisTempat = await context.db
      .select({ tempat: places })
      .from(placeFollows)
      .innerJoin(places, eq(placeFollows.placeId, places.id))
      .where(and(eq(placeFollows.userId, penggunaId), TEMPAT_TAMPIL))
      .orderBy(asc(places.name), asc(places.id));
    return {
      pemateri: barisPemateri.map((r) => ringkasPemateri(r.pemateri)),
      tempat: barisTempat.map(({ tempat: x }) => ({
        id: x.id,
        jenis: x.kind,
        nama: x.name,
        alamat: x.address,
        zonaWaktu: x.timeZone,
        status: statusTampil(x.status),
      })),
    };
  });

export const ikutiRouter = { tambah, hapus, daftar };
