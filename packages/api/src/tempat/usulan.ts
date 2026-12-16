import { ORPCError } from "@orpc/server";
import { places } from "@workspace/db";
import { z } from "zod";

import { butuhLogin } from "../procedures.ts";
import { pakaiJatahUsulan } from "../usulan/batas.ts";
import { zonaWaktuDariKoordinat } from "../zona-waktu.ts";
import { cariTempatMirip, TempatMiripSchema } from "./duplikat.ts";

const LokasiSchema = z.object({
  lat: z.number().min(-90, "Lokasi tidak valid").max(90, "Lokasi tidak valid"),
  lng: z.number().min(-180, "Lokasi tidak valid").max(180, "Lokasi tidak valid"),
});

export const UsulanTempatSchema = z.object({
  jenis: z.enum(["mosque", "musalla", "building", "open_space"], { error: "Pilih jenis Tempat" }),
  nama: z.string().trim().min(1, "Nama wajib diisi").max(120, "Nama terlalu panjang"),
  /** Alamat atau patokan ("belakang pos ronda"); disimpan sebagai `alamat`. */
  patokan: z.string().trim().max(200, "Patokan terlalu panjang").optional(),
  lokasi: LokasiSchema,
  /** Pengguna sudah melihat Tempat yang mirip dan menyatakan ini Tempat lain. */
  bukanDuplikat: z.boolean().optional(),
});

/** Cek duplikat sambil mengisi form (sebelum menekan Kirim). */
const cekDuplikat = butuhLogin
  .input(UsulanTempatSchema.pick({ nama: true, lokasi: true }))
  .output(z.array(TempatMiripSchema))
  .handler(({ input, context }) => cariTempatMirip(context.db, input));

const usulkan = butuhLogin
  .input(UsulanTempatSchema)
  .output(
    z.discriminatedUnion("hasil", [
      z.object({ hasil: z.literal("dibuat"), tempat: z.object({ id: z.uuid() }) }),
      /** Tidak ada yang disimpan; tawarkan Tempat ini (dan Konfirmasi atasnya). */
      z.object({ hasil: z.literal("duplikat"), duplikat: z.array(TempatMiripSchema) }),
    ]),
  )
  .handler(async ({ input, context }) => {
    const sekarang = context.clock.now();
    const zonaWaktu = zonaWaktuDariKoordinat(input.lokasi.lat, input.lokasi.lng);
    if (!zonaWaktu) {
      throw new ORPCError("BAD_REQUEST", { message: "Titik ini di luar wilayah Indonesia" });
    }

    return context.db.transaction(async (tx) => {
      if (!input.bukanDuplikat) {
        const duplikat = await cariTempatMirip(tx, input);
        if (duplikat.length) return { hasil: "duplikat" as const, duplikat };
      }
      await pakaiJatahUsulan(tx, context.pengguna, sekarang, 1);
      const [row] = await tx
        .insert(places)
        .values({
          kind: input.jenis,
          name: input.nama,
          address: input.patokan || null,
          location: { x: input.lokasi.lng, y: input.lokasi.lat },
          timeZone: zonaWaktu,
          status: "proposed",
          proposerId: context.pengguna.id,
          createdAt: sekarang,
        })
        .returning({ id: places.id });
      return { hasil: "dibuat" as const, tempat: { id: row!.id } };
    });
  });

/** Prosedur Usulan Tempat baru (drop pin), digabung ke `tempatRouter`. */
export const usulanTempatRouter = { usulkan, cekDuplikat };
