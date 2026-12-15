import { ORPCError } from "@orpc/server";
import { kajian, kajianPemateri, pemateri, tempat, type Db } from "@workspace/db";
import { genderDariGelar } from "@workspace/db/gelar";
import { tanggalLokal, type TempatJadwal } from "@workspace/jadwal";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { kabarkanKajianBaru } from "../notifikasi/kajian-baru.ts";
import { butuhLogin } from "../procedures.ts";
import { PEMATERI_TAMPIL, TEMPAT_TAMPIL } from "../tampil.ts";
import { pakaiJatahUsulan } from "../usulan/batas.ts";
import { cariKajianMirip, KajianMiripSchema } from "./duplikat.ts";
import { HariSchema, NamaSholatSchema } from "./schema.ts";

const unik = <T>(xs: T[]) => [...new Set(xs)];

const HariSchemaIsian = z.enum(HariSchema.options, { error: "Hari tidak valid" });
const PekanKeSchema = z
  .number()
  .int()
  .min(1, "Pekan ke-N hanya 1 sampai 5")
  .max(5, "Pekan ke-N hanya 1 sampai 5");

/** `Pola` dari isian form, dengan pesan berbahasa Indonesia. */
const PolaIsianSchema = z.discriminatedUnion("jenis", [
  z.object({
    jenis: z.literal("mingguan"),
    hari: z.array(HariSchemaIsian).min(1, "Pilih minimal satu hari").transform(unik),
  }),
  z.object({
    jenis: z.literal("bulanan"),
    hari: HariSchemaIsian,
    pekanKe: z.array(PekanKeSchema).min(1, "Pilih minimal satu pekan").transform(unik),
  }),
  z.object({ jenis: z.literal("sekali"), tanggal: z.iso.date({ error: "Tanggal tidak valid" }) }),
]);

const WaktuIsianSchema = z.discriminatedUnion("jenis", [
  z.object({
    jenis: z.literal("jam"),
    jam: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Jam tidak valid"),
  }),
  z.object({
    jenis: z.literal("bada"),
    sholat: z.enum(NamaSholatSchema.options, { error: "Sholat tidak valid" }),
  }),
]);

export const PemateriBaruSchema = z.object({
  nama: z
    .string()
    .trim()
    .min(1, "Nama Pemateri wajib diisi")
    .max(100, "Nama Pemateri terlalu panjang"),
  gelar: z.string().trim().max(40, "Gelar terlalu panjang").optional(),
  /** Hanya dipakai bila gelarnya netral; selain itu gender diturunkan dari gelar. */
  gender: z.enum(["pria", "wanita"]).optional(),
  alias: z
    .array(z.string().trim().min(1, "Alias tidak boleh kosong").max(100))
    .max(10, "Maksimal 10 alias")
    .optional(),
});

export const UsulanKajianSchema = z.object({
  tempatId: z.uuid(),
  judul: z.string().trim().min(1, "Judul wajib diisi").max(120, "Judul terlalu panjang"),
  pola: PolaIsianSchema,
  waktu: WaktuIsianSchema,
  /** Pemateri yang sudah ada (`id`) atau Usulan Pemateri baru (`baru`), sesuai urutan. */
  pemateri: z
    .array(z.union([z.object({ id: z.uuid() }), z.object({ baru: PemateriBaruSchema })]))
    .max(10, "Maksimal 10 Pemateri"),
  tema: z.string().trim().max(200, "Tema terlalu panjang").optional(),
  audiens: z.enum(["umum", "muslimah", "ikhwan"]).optional(),
  linkLive: z.url({ protocol: /^https?$/, error: "Link live harus berupa URL" }).optional(),
  catatan: z.string().trim().max(500, "Catatan terlalu panjang").optional(),
  /** Pengguna sudah melihat Kajian yang mirip dan menyatakan ini Kajian lain. */
  bukanDuplikat: z.boolean().optional(),
});

const IsianWaktuSchema = UsulanKajianSchema.pick({ tempatId: true, pola: true, waktu: true });

const cekDuplikat = butuhLogin
  .input(IsianWaktuSchema)
  .output(z.array(KajianMiripSchema))
  .handler(async ({ input, context }) => {
    const lokasi = await muatTempat(context.db, input.tempatId);
    return cariKajianMirip(context.db, input, lokasi, context.clock.now());
  });

const usulkan = butuhLogin
  .input(UsulanKajianSchema)
  .output(
    z.discriminatedUnion("hasil", [
      z.object({ hasil: z.literal("dibuat"), kajian: z.object({ id: z.uuid() }) }),
      /** Tidak ada yang disimpan; tawarkan Konfirmasi atas Kajian ini. */
      z.object({ hasil: z.literal("duplikat"), duplikat: z.array(KajianMiripSchema) }),
    ]),
  )
  .handler(async ({ input, context }) => {
    const sekarang = context.clock.now();
    const pengusulId = context.pengguna.id;

    for (const p of input.pemateri) {
      if ("baru" in p && !genderDariGelar(p.baru.gelar) && !p.baru.gender) {
        throw new ORPCError("BAD_REQUEST", { message: `Pilih gender untuk ${p.baru.nama}` });
      }
    }

    return context.db.transaction(async (tx) => {
      const lokasi = await muatTempat(tx, input.tempatId);
      if (
        input.pola.jenis === "sekali" &&
        input.pola.tanggal < tanggalLokal(sekarang, lokasi.zonaWaktu)
      ) {
        throw new ORPCError("BAD_REQUEST", { message: "Tanggal sudah lewat" });
      }
      if (!input.bukanDuplikat) {
        const duplikat = await cariKajianMirip(tx, input, lokasi, sekarang);
        if (duplikat.length) return { hasil: "duplikat" as const, duplikat };
      }
      const pemateriBaru = input.pemateri.filter((p) => "baru" in p).length;
      await pakaiJatahUsulan(tx, context.pengguna, sekarang, 1 + pemateriBaru);

      const pemateriIds = await siapkanPemateri(tx, input.pemateri, { pengusulId, sekarang });

      const [row] = await tx
        .insert(kajian)
        .values({
          tempatId: input.tempatId,
          jenis: input.pola.jenis === "sekali" ? "sekali" : "rutin",
          pola: input.pola,
          waktu: input.waktu,
          judul: input.judul,
          tema: input.tema || null,
          audiens: input.audiens ?? "umum",
          linkLive: input.linkLive || null,
          catatan: input.catatan || null,
          status: "usulan",
          pengusulId,
          dibuatPada: sekarang,
        })
        .returning({ id: kajian.id });
      const kajianId = row!.id;

      if (pemateriIds.length) {
        await tx
          .insert(kajianPemateri)
          .values(pemateriIds.map((pemateriId, urutan) => ({ kajianId, pemateriId, urutan })));
      }
      await kabarkanKajianBaru(tx, kajianId);
      return { hasil: "dibuat" as const, kajian: { id: kajianId } };
    });
  });

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Lokasi Tempat tujuan Usulan; Tempat yang tidak tampil ke publik dianggap tidak ada. */
async function muatTempat(db: Db | Tx, id: string): Promise<TempatJadwal> {
  const [row] = await db
    .select({ lokasi: tempat.lokasi, zonaWaktu: tempat.zonaWaktu })
    .from(tempat)
    .where(and(eq(tempat.id, id), TEMPAT_TAMPIL));
  if (!row) throw new ORPCError("NOT_FOUND", { message: "Tempat tidak ditemukan" });
  return { lng: row.lokasi.x, lat: row.lokasi.y, zonaWaktu: row.zonaWaktu };
}

/** Id Pemateri sesuai urutan: yang ada dicek (hasil gabungan diikuti), yang baru dibuat sebagai Usulan. */
export async function siapkanPemateri(
  tx: Tx,
  daftar: ({ id: string } | { baru: z.infer<typeof PemateriBaruSchema> })[],
  { pengusulId, sekarang }: { pengusulId: string; sekarang: Date },
): Promise<string[]> {
  const idAda = daftar.flatMap((p) => ("id" in p ? [p.id] : []));
  const ada = idAda.length
    ? await tx
        .select({ id: pemateri.id, digabungKe: pemateri.digabungKe })
        .from(pemateri)
        .where(and(inArray(pemateri.id, idAda), PEMATERI_TAMPIL))
    : [];
  const tujuan = new Map(ada.map((p) => [p.id, p.digabungKe ?? p.id]));

  const hasil: string[] = [];
  for (const p of daftar) {
    if ("id" in p) {
      const id = tujuan.get(p.id);
      if (!id) throw new ORPCError("BAD_REQUEST", { message: "Pemateri tidak ditemukan" });
      hasil.push(id);
      continue;
    }
    const { nama, gelar, gender, alias } = p.baru;
    const [baru] = await tx
      .insert(pemateri)
      .values({
        nama,
        gelar: gelar || null,
        gender: genderDariGelar(gelar) ?? gender!,
        alias: alias ?? [],
        status: "usulan",
        pengusulId,
        dibuatPada: sekarang,
      })
      .returning({ id: pemateri.id });
    hasil.push(baru!.id);
  }
  return [...new Set(hasil)];
}

export const kajianRouter = { usulkan, cekDuplikat };
