import { z } from "zod";

import { butuhLogin } from "../procedures.ts";
import { hitungJatahUsulan } from "./batas.ts";

/** Sisa jatah Usulan hari ini, untuk ditampilkan di form. */
const jatah = butuhLogin
  .output(
    z.object({
      batas: z.number().int(),
      terpakai: z.number().int(),
      sisa: z.number().int(),
      akunBaru: z.boolean(),
    }),
  )
  .handler(({ context }) => hitungJatahUsulan(context.db, context.pengguna, context.clock.now()));

export const usulanRouter = { jatah };
