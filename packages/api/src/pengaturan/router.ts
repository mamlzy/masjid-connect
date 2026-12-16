import { settings } from "@workspace/db";
import { z } from "zod";

import { bacaAmbang, evaluasiUlangSemua } from "../konfirmasi/verifikasi.ts";
import { khususAdmin, publik } from "../procedures.ts";

const AmbangSchema = z.object({
  /** Terverifikasi butuh minimal sekian Konfirmasi benar dari akun berbeda ... */
  ambangKonfirmasi: z
    .number()
    .int()
    .min(1, "Ambang Konfirmasi minimal 1")
    .max(50, "Ambang Konfirmasi maksimal 50"),
  /** ... dan skor bersih ≥ ambangSkor. Ditolak pada skor ≤ −ambangSkor. */
  ambangSkor: z.number().int().min(1, "Ambang skor minimal 1").max(50, "Ambang skor maksimal 50"),
});

/** Ambang verifikasi yang sedang berlaku. */
const ambang = publik.output(AmbangSchema).handler(({ context }) => bacaAmbang(context.db));

/** Ubah ambang verifikasi. Usulan yang sudah memenuhi ambang baru langsung berpindah status. */
const ubahAmbang = khususAdmin
  .input(AmbangSchema)
  .output(AmbangSchema)
  .handler(({ input, context }) =>
    context.db.transaction(async (tx) => {
      const nilai = {
        confirmationThreshold: input.ambangKonfirmasi,
        scoreThreshold: input.ambangSkor,
        updatedAt: context.clock.now(),
      };
      await tx
        .insert(settings)
        .values({ id: true, ...nilai })
        .onConflictDoUpdate({ target: settings.id, set: nilai });
      await evaluasiUlangSemua(tx, input);
      return input;
    }),
  );

export const pengaturanRouter = { ambang, ubahAmbang };
