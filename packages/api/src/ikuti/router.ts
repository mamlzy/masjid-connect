import { ORPCError } from "@orpc/server";
import { ikutiPemateri, ikutiTempat, pemateri, tempat, type Db } from "@workspace/db";
import { and, asc, count, eq } from "drizzle-orm";
import { z } from "zod";

import { PemateriRingkasSchema } from "../kajian/schema.ts";
import { ringkasPemateri } from "../kajian/sesi.ts";
import { butuhLogin } from "../procedures.ts";
import { bukanUsulanDitahan, TEMPAT_TAMPIL } from "../tampil.ts";

const TargetSchema = z.object({ jenis: z.enum(["pemateri", "tempat"]), id: z.uuid() });
type Target = z.infer<typeof TargetSchema>;

const StatusIkutiSchema = z.object({ diikuti: z.boolean(), jumlahPengikut: z.number().int() });

export const TempatRingkasSchema = z.object({
  id: z.uuid(),
  jenis: z.enum(["masjid", "musholla", "gedung", "ruang_terbuka"]),
  nama: z.string(),
  alamat: z.string().nullable(),
  zonaWaktu: z.enum(["WIB", "WITA", "WIT"]),
  status: z.enum(["usulan", "terverifikasi"]),
});

/** Jumlah Pengguna yang mengikuti satu Tempat (dipakai juga oleh `tempat.detail`). */
export async function jumlahPengikutTempat(db: Db, tempatId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(ikutiTempat)
    .where(eq(ikutiTempat.tempatId, tempatId));
  return row?.n ?? 0;
}

async function jumlahPengikut(db: Db, target: Target): Promise<number> {
  if (target.jenis === "tempat") return jumlahPengikutTempat(db, target.id);
  const [row] = await db
    .select({ n: count() })
    .from(ikutiPemateri)
    .where(eq(ikutiPemateri.pemateriId, target.id));
  return row?.n ?? 0;
}

async function pastikanAda(db: Db, target: Target): Promise<void> {
  const [row] =
    target.jenis === "tempat"
      ? await db
          .select({ id: tempat.id })
          .from(tempat)
          .where(and(eq(tempat.id, target.id), TEMPAT_TAMPIL))
      : await db
          .select({ id: pemateri.id })
          .from(pemateri)
          .where(and(eq(pemateri.id, target.id), bukanUsulanDitahan(pemateri)));
  if (!row) {
    throw new ORPCError("NOT_FOUND", {
      message: target.jenis === "tempat" ? "Tempat tidak ditemukan" : "Pemateri tidak ditemukan",
    });
  }
}

/** Ikuti Pemateri atau Tempat. Mengikuti dua kali tidak menambah apa-apa. */
const tambah = butuhLogin
  .input(TargetSchema)
  .output(StatusIkutiSchema)
  .handler(async ({ input, context }) => {
    await pastikanAda(context.db, input);
    const penggunaId = context.pengguna.id;
    const dibuatPada = context.clock.now();
    if (input.jenis === "tempat") {
      await context.db
        .insert(ikutiTempat)
        .values({ penggunaId, tempatId: input.id, dibuatPada })
        .onConflictDoNothing();
    } else {
      await context.db
        .insert(ikutiPemateri)
        .values({ penggunaId, pemateriId: input.id, dibuatPada })
        .onConflictDoNothing();
    }
    return { diikuti: true, jumlahPengikut: await jumlahPengikut(context.db, input) };
  });

/** Berhenti Ikuti. Tidak error bila memang tidak sedang mengikuti. */
const hapus = butuhLogin
  .input(TargetSchema)
  .output(StatusIkutiSchema)
  .handler(async ({ input, context }) => {
    const penggunaId = context.pengguna.id;
    if (input.jenis === "tempat") {
      await context.db
        .delete(ikutiTempat)
        .where(and(eq(ikutiTempat.penggunaId, penggunaId), eq(ikutiTempat.tempatId, input.id)));
    } else {
      await context.db
        .delete(ikutiPemateri)
        .where(
          and(eq(ikutiPemateri.penggunaId, penggunaId), eq(ikutiPemateri.pemateriId, input.id)),
        );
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
      .select({ pemateri })
      .from(ikutiPemateri)
      .innerJoin(pemateri, eq(ikutiPemateri.pemateriId, pemateri.id))
      .where(and(eq(ikutiPemateri.penggunaId, penggunaId), bukanUsulanDitahan(pemateri)))
      .orderBy(asc(pemateri.nama), asc(pemateri.id));
    const barisTempat = await context.db
      .select({ tempat })
      .from(ikutiTempat)
      .innerJoin(tempat, eq(ikutiTempat.tempatId, tempat.id))
      .where(and(eq(ikutiTempat.penggunaId, penggunaId), TEMPAT_TAMPIL))
      .orderBy(asc(tempat.nama), asc(tempat.id));
    return {
      pemateri: barisPemateri.map((r) => ringkasPemateri(r.pemateri)),
      tempat: barisTempat.map(({ tempat: x }) => ({
        id: x.id,
        jenis: x.jenis,
        nama: x.nama,
        alamat: x.alamat,
        zonaWaktu: x.zonaWaktu,
        status: x.status === "terverifikasi" ? ("terverifikasi" as const) : ("usulan" as const),
      })),
    };
  });

export const ikutiRouter = { tambah, hapus, daftar };
