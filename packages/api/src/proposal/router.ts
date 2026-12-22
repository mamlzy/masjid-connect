import { z } from "zod";

import { TargetKindSchema } from "../confirmation/router.ts";
import { requireLogin } from "../procedures.ts";
import { countProposalQuota } from "./quota.ts";
import { withdrawProposal } from "./withdraw.ts";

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

/** Withdraws the User's own Proposal; it is no longer shown anywhere. */
const withdraw = requireLogin
  .input(z.object({ kind: TargetKindSchema, id: z.uuid() }))
  .output(z.object({ status: z.literal("withdrawn") }))
  .handler(async ({ input, context }) => {
    await context.db.transaction((tx) =>
      withdrawProposal(tx, { ...input, userId: context.user.id }),
    );
    return { status: "withdrawn" as const };
  });

export const proposalRouter = { quota, withdraw };
