import { z } from "zod";

import { requireLogin } from "../procedures.ts";
import { countProposalQuota } from "./quota.ts";

/** Today's remaining proposal quota, to show on the form; no limit (null) for an Admin. */
const quota = requireLogin
  .output(
    z.object({
      limit: z.number().int().nullable(),
      used: z.number().int(),
      remaining: z.number().int().nullable(),
      newAccount: z.boolean(),
    }),
  )
  .handler(({ context }) => countProposalQuota(context.db, context.user, context.clock.now()));

export const proposalRouter = { quota };
