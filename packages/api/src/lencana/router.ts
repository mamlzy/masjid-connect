import { LENCANA, JENIS_LENCANA } from "@workspace/db/lencana";
import { z } from "zod";

import { butuhLogin } from "../procedures.ts";
import { hitungKontribusi, muatLencana, progresLencana } from "./kontribusi.ts";

export const JenisLencanaSchema = z.enum(JENIS_LENCANA);

const JumlahSchema = z.object({
  kajian: z.number().int(),
  tempat: z.number().int(),
  perubahan: z.number().int(),
  usulanEdit: z.number().int(),
  konfirmasi: z.number().int(),
  foto: z.number().int(),
});

export const LencanaSayaSchema = z.object({
  jenis: JenisLencanaSchema,
  nama: z.string(),
  syarat: z.string(),
  ambang: z.number().int(),
  /** Jumlah kontribusi Terverifikasi saat ini untuk syarat ini (bisa melebihi ambang). */
  progres: z.number().int(),
  diraih: z.boolean(),
  diraihPada: z.iso.datetime().nullable(),
});

/** Kontribusiku: jumlah kontribusi Terverifikasi dan keenam Lencana, urut tampil. */
const saya = butuhLogin
  .output(z.object({ jumlah: JumlahSchema, lencana: z.array(LencanaSayaSchema) }))
  .handler(async ({ context }) => {
    const id = context.pengguna.id;
    const jumlah = (await hitungKontribusi(context.db, [id])).get(id)!;
    const diraih = (await muatLencana(context.db, [id])).get(id)!;
    return {
      jumlah,
      lencana: LENCANA.map((l) => ({
        jenis: l.jenis,
        nama: l.nama,
        syarat: l.syarat,
        ambang: l.ambang,
        progres: progresLencana(l.jenis, jumlah),
        diraih: diraih.has(l.jenis),
        diraihPada: diraih.get(l.jenis)?.toISOString() ?? null,
      })),
    };
  });

export const kontribusiRouter = { saya };
