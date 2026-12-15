import { ORPCError } from "@orpc/server";
import { z } from "zod";

import { khususAdmin } from "../procedures.ts";
import { ANTREAN, JENIS_ANTREAN } from "./antrean.ts";
import { ItemAntreanSchema } from "./item.ts";

/** Batas item per jenis dalam satu daftar antrean. */
const BATAS_DAFTAR = 50;

const JenisAntreanSchema = z.enum(JENIS_ANTREAN);

/** Tab antrean: setiap jenis Usulan dengan jumlah yang menunggu keputusan. */
const ringkasan = khususAdmin
  .output(z.array(z.object({ jenis: JenisAntreanSchema, label: z.string(), jumlah: z.number() })))
  .handler(async ({ context }) =>
    Promise.all(
      JENIS_ANTREAN.map(async (jenis) => ({
        jenis,
        label: ANTREAN[jenis].label,
        jumlah: await ANTREAN[jenis].hitung(context.db),
      })),
    ),
  );

/** Usulan satu jenis yang menunggu keputusan, terlama dulu. */
const daftar = khususAdmin
  .input(z.object({ jenis: JenisAntreanSchema }))
  .output(z.array(ItemAntreanSchema))
  .handler(({ input, context }) => ANTREAN[input.jenis].daftar(context.db, BATAS_DAFTAR));

/** Setujui (→ Terverifikasi) atau tolak (→ Ditolak) satu Usulan secara langsung. */
const putuskan = khususAdmin
  .input(
    z.object({ jenis: JenisAntreanSchema, id: z.uuid(), keputusan: z.enum(["setujui", "tolak"]) }),
  )
  .output(z.object({ status: z.enum(["terverifikasi", "ditolak"]) }))
  .handler(async ({ input, context }) => {
    await context.db.transaction((tx) =>
      ANTREAN[input.jenis].putuskan(tx, input.id, input.keputusan),
    );
    return { status: input.keputusan === "setujui" ? "terverifikasi" : "ditolak" };
  });

const belum = () => {
  throw new ORPCError("NOT_IMPLEMENTED");
};

export const adminRouter = {
  antrean: { ringkasan, daftar, putuskan },
  kajian: { berhenti: khususAdmin.input(z.object({ id: z.uuid() })).handler(belum) },
  ditahan: {
    daftar: khususAdmin.handler(belum),
    pulihkan: khususAdmin.input(z.object({ penggunaId: z.string() })).handler(belum),
    pertahankan: khususAdmin.input(z.object({ penggunaId: z.string() })).handler(belum),
  },
};
