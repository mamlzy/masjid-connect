import { z } from "zod";

import { requireLogin } from "../procedures.ts";
import { countProposalQuota } from "./batas.ts";

/** Sisa jatah Usulan hari ini, untuk ditampilkan di form. */
const quota = requireLogin
  .output(
    z.object({
      limit: z.number().int(),
      used: z.number().int(),
      remaining: z.number().int(),
      newAccount: z.boolean(),
    }),
  )
  .handler(({ context }) => countProposalQuota(context.db, context.user, context.clock.now()));

export const proposalRouter = { quota };
