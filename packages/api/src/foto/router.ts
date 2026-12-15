import { randomUUID } from "node:crypto";

import { ORPCError } from "@orpc/server";
import { fotoJamaah, pengguna, tempat, type Db } from "@workspace/db";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";

import type { PhotoStorage } from "../context.ts";
import { butuhLogin, publik } from "../procedures.ts";
import { TEMPAT_TAMPIL } from "../tampil.ts";
import { bersihkanWebp } from "./webp.ts";

/** Batas ukuran berkas. Klien menargetkan ±300 KB; ini batas longgar untuk server. */
export const BATAS_UKURAN_FOTO = 1_000_000;
/** Klien mengecilkan sisi terpanjang ke ±1600 px. */
export const BATAS_SISI_FOTO = 2000;

export const FotoJamaahSchema = z.object({
  id: z.uuid(),
  url: z.string(),
  lebar: z.number().int(),
  tinggi: z.number().int(),
  kajian: z.object({ id: z.uuid(), judul: z.string() }).nullable(),
  pengunggah: z.object({ id: z.string(), namaTampilan: z.string() }),
  dibuatPada: z.iso.datetime({ offset: true }),
});
export type FotoJamaah = z.infer<typeof FotoJamaahSchema>;

async function pastikanTempatTampil(db: Db, tempatId: string): Promise<void> {
  const [row] = await db
    .select({ id: tempat.id })
    .from(tempat)
    .where(and(eq(tempat.id, tempatId), TEMPAT_TAMPIL));
  if (!row) throw new ORPCError("NOT_FOUND", { message: "Tempat tidak ditemukan" });
}

async function muatFotoJamaah(
  db: Db,
  storage: PhotoStorage,
  tempatId: string,
): Promise<FotoJamaah[]> {
  const rows = await db
    .select({
      id: fotoJamaah.id,
      kunci: fotoJamaah.kunci,
      lebar: fotoJamaah.lebar,
      tinggi: fotoJamaah.tinggi,
      dibuatPada: fotoJamaah.dibuatPada,
      pengunggahId: pengguna.id,
      namaTampilan: pengguna.namaTampilan,
    })
    .from(fotoJamaah)
    .innerJoin(pengguna, eq(pengguna.id, fotoJamaah.pengunggahId))
    .where(and(eq(fotoJamaah.tempatId, tempatId), eq(fotoJamaah.status, "tampil")))
    .orderBy(desc(fotoJamaah.dibuatPada), desc(fotoJamaah.id));
  return rows.map((r) => ({
    id: r.id,
    url: storage.publicUrl(r.kunci),
    lebar: r.lebar,
    tinggi: r.tinggi,
    kajian: null,
    pengunggah: { id: r.pengunggahId, namaTampilan: r.namaTampilan },
    dibuatPada: r.dibuatPada.toISOString(),
  }));
}

/** Unggah Foto Jamaah untuk sebuah Tempat. */
const unggah = butuhLogin
  .input(z.object({ tempatId: z.uuid(), berkas: z.file() }))
  .output(FotoJamaahSchema)
  .handler(async ({ input, context }) => {
    const { db, clock, photoStorage } = context;
    await pastikanTempatTampil(db, input.tempatId);
    if (input.berkas.size > BATAS_UKURAN_FOTO) {
      throw new ORPCError("BAD_REQUEST", { message: "Foto terlalu besar. Ukuran maksimal 1 MB." });
    }
    // Jangan percaya klien: periksa isi berkasnya sendiri, dan buang EXIF/XMP yang tersisa.
    const info = bersihkanWebp(new Uint8Array(await input.berkas.arrayBuffer()));
    if (!info) throw new ORPCError("BAD_REQUEST", { message: "Foto harus berformat WebP" });
    if (Math.max(info.lebar, info.tinggi) > BATAS_SISI_FOTO) {
      throw new ORPCError("BAD_REQUEST", {
        message: `Foto terlalu besar. Sisi terpanjang maksimal ${BATAS_SISI_FOTO} px.`,
      });
    }

    const id = randomUUID();
    const kunci = `jamaah/${input.tempatId}/${id}.webp`;
    const sekarang = clock.now();
    await db.transaction(async (tx) => {
      await tx.insert(fotoJamaah).values({
        id,
        tempatId: input.tempatId,
        pengunggahId: context.pengguna.id,
        kunci,
        lebar: info.lebar,
        tinggi: info.tinggi,
        ukuran: info.isi.length,
        dibuatPada: sekarang,
      });
      await photoStorage.put(kunci, info.isi, "image/webp");
    });
    const [foto] = (await muatFotoJamaah(db, photoStorage, input.tempatId)).filter(
      (f) => f.id === id,
    );
    return foto!;
  });

/** Foto sebuah Tempat untuk tab Foto Jamaah dan Foto Arsip. */
const tempatFoto = publik
  .input(z.object({ tempatId: z.uuid() }))
  .output(z.object({ jamaah: z.array(FotoJamaahSchema), arsip: z.array(z.never()) }))
  .handler(async ({ input, context }) => {
    await pastikanTempatTampil(context.db, input.tempatId);
    return {
      jamaah: await muatFotoJamaah(context.db, context.photoStorage, input.tempatId),
      arsip: [],
    };
  });

export const fotoRouter = { unggah, tempat: tempatFoto };
