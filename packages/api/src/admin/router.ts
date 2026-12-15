import { ORPCError } from "@orpc/server";
import { kajian } from "@workspace/db";
import { and, eq, inArray } from "drizzle-orm";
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

/**
 * Tetapkan Kajian (Usulan atau Terverifikasi) menjadi Berhenti secara langsung. Kajian
 * Berhenti hilang dari peta dan semua daftar publik (KAJIAN_TAMPIL).
 */
const berhenti = khususAdmin
  .input(z.object({ id: z.uuid() }))
  .output(z.object({ status: z.literal("berhenti") }))
  .handler(async ({ input, context }) => {
    const [row] = await context.db
      .update(kajian)
      .set({ status: "berhenti" })
      .where(and(eq(kajian.id, input.id), inArray(kajian.status, ["usulan", "terverifikasi"])))
      .returning({ id: kajian.id });
    if (!row) throw new ORPCError("NOT_FOUND", { message: "Kajian tidak ditemukan" });
    return { status: "berhenti" as const };
  });

const belum = () => {
  throw new ORPCError("NOT_IMPLEMENTED");
};

export const adminRouter = {
  antrean: { ringkasan, daftar, putuskan },
  kajian: { berhenti },
  ditahan: {
    daftar: khususAdmin.handler(belum),
    pulihkan: khususAdmin.input(z.object({ penggunaId: z.string() })).handler(belum),
    pertahankan: khususAdmin.input(z.object({ penggunaId: z.string() })).handler(belum),
  },
};
