import { z } from "zod";

import { requireLogin } from "../procedures.ts";
import { countProposalQuota } from "./quota.ts";

/** Today's remaining proposal quota, to show on the form. */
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
