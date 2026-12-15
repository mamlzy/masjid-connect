import { ORPCError } from "@orpc/server";
import { kajian, perubahan, tempat, type Db } from "@workspace/db";
import { genderDariGelar } from "@workspace/db/gelar";
import { BATAS_HARI_PERUBAHAN, sesiBisaDiubah } from "@workspace/jadwal";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";

import { PemateriBaruSchema, siapkanPemateri } from "../kajian/router.ts";
import { SUMBER_DITOLAK, type Tx } from "../konfirmasi/target.ts";
import { butuhLogin } from "../procedures.ts";
import { bukanUsulanDitahan, KAJIAN_DAN_TEMPAT_TAMPIL } from "../tampil.ts";
import { pakaiJatahUsulan } from "../usulan/batas.ts";
import { kabarkanPerubahan } from "./kabar.ts";

const Dasar = {
  kajianId: z.uuid(),
  /** Tanggal Sesi, lokal Tempat. */
  tanggal: z.iso.date({ error: "Tanggal tidak valid" }),
};

export const IsianPerubahanSchema = z.discriminatedUnion("jenis", [
  z.object({ ...Dasar, jenis: z.literal("libur") }),
  z.object({
    ...Dasar,
    jenis: z.literal("ganti_pemateri"),
    /** Pemateri pengganti yang sudah ada (`id`) atau Usulan Pemateri baru (`baru`), urut. */
    pemateri: z
      .array(z.union([z.object({ id: z.uuid() }), z.object({ baru: PemateriBaruSchema })]))
      .min(1, "Pilih minimal satu Pemateri pengganti")
      .max(10, "Maksimal 10 Pemateri"),
  }),
  z.object({
    ...Dasar,
    jenis: z.literal("ganti_jam"),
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
    if (input.jenis === "ganti_pemateri") {
      for (const p of input.pemateri) {
        if ("baru" in p && !genderDariGelar(p.baru.gelar) && !p.baru.gender) {
          throw new ORPCError("BAD_REQUEST", { message: `Pilih gender untuk ${p.baru.nama}` });
        }
      }
    }

    return context.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ kajian, lokasi: tempat.lokasi, zonaWaktu: tempat.zonaWaktu })
        .from(kajian)
        .innerJoin(tempat, eq(kajian.tempatId, tempat.id))
        .where(and(eq(kajian.id, input.kajianId), KAJIAN_DAN_TEMPAT_TAMPIL));
      if (!row) throw new ORPCError("NOT_FOUND", { message: "Kajian tidak ditemukan" });

      const cek = sesiBisaDiubah({
        kajian: { pola: row.kajian.pola, waktu: row.kajian.waktu, pemateri: [] },
        tempat: { lng: row.lokasi.x, lat: row.lokasi.y, zonaWaktu: row.zonaWaktu },
        tanggal: input.tanggal,
        sekarang,
      });
      if (cek.hasil !== "boleh") {
        throw new ORPCError("BAD_REQUEST", { message: PESAN_SESI[cek.hasil] });
      }
      if (input.jenis === "ganti_jam" && !cek.sesi.perkiraan && cek.sesi.jamMulai === input.jam) {
        throw new ORPCError("BAD_REQUEST", { message: "Jam baru sama dengan jadwal biasanya" });
      }

      const sama = await cariPerubahanSama(tx, input);
      if (sama) return { hasil: "sudah_ada" as const, perubahan: { id: sama } };

      const pemateriBaru =
        input.jenis === "ganti_pemateri" ? input.pemateri.filter((p) => "baru" in p).length : 0;
      await pakaiJatahUsulan(tx, context.pengguna, sekarang, 1 + pemateriBaru);

      const [baru] = await tx
        .insert(perubahan)
        .values({
          kajianId: input.kajianId,
          tanggal: input.tanggal,
          jenis: input.jenis,
          pemateri:
            input.jenis === "ganti_pemateri"
              ? await siapkanPemateri(tx, input.pemateri, { pengusulId, sekarang })
              : null,
          jam: input.jenis === "ganti_jam" ? input.jam : null,
          status: "usulan",
          pengusulId,
          dibuatPada: sekarang,
        })
        .returning({ id: perubahan.id });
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
      .where(and(eq(t.pengusulId, penggunaId), eq(t.status, "terverifikasi")))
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
    .select({ id: perubahan.id, pemateri: perubahan.pemateri, jam: perubahan.jam })
    .from(perubahan)
    .where(
      and(
        eq(perubahan.kajianId, input.kajianId),
        eq(perubahan.tanggal, input.tanggal),
        eq(perubahan.jenis, input.jenis),
        ne(perubahan.status, "ditolak"),
        bukanUsulanDitahan(perubahan),
      ),
    );
  const cocok = ada.find((p) => {
    switch (input.jenis) {
      case "libur":
        return true;
      case "ganti_jam":
        return p.jam === input.jam;
      case "ganti_pemateri": {
        const ids = input.pemateri.map((x) => ("id" in x ? x.id : null));
        return ids.every(Boolean) && ids.join() === (p.pemateri ?? []).join();
      }
    }
  });
  return cocok?.id ?? null;
}

export const perubahanRouter = { catat, bolehCatat };
