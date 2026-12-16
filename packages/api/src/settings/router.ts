import { settings } from "@workspace/db";
import { z } from "zod";

import { readThresholds, reevaluateAll } from "../confirmation/verification.ts";
import { adminOnly, publicProcedure } from "../procedures.ts";

const ThresholdSchema = z.object({
  /** Verified needs at least this many correct Confirmations from different accounts ... */
  confirmationThreshold: z
    .number()
    .int()
    .min(1, "Ambang Konfirmasi minimal 1")
    .max(50, "Ambang Konfirmasi maksimal 50"),
  /** ... and a net score ≥ scoreThreshold. Rejected at a score ≤ −scoreThreshold. */
  scoreThreshold: z
    .number()
    .int()
    .min(1, "Ambang skor minimal 1")
    .max(50, "Ambang skor maksimal 50"),
});

/** The verification thresholds currently in effect. */
const thresholds = publicProcedure
  .output(ThresholdSchema)
  .handler(({ context }) => readThresholds(context.db));

/** Changes the verification thresholds. Proposals that already meet the new thresholds change status at once. */
const updateThresholds = adminOnly
  .input(ThresholdSchema)
  .output(ThresholdSchema)
  .handler(({ input, context }) =>
    context.db.transaction(async (tx) => {
      const value = {
        confirmationThreshold: input.confirmationThreshold,
        scoreThreshold: input.scoreThreshold,
        updatedAt: context.clock.now(),
      };
      await tx
        .insert(settings)
        .values({ id: true, ...value })
        .onConflictDoUpdate({ target: settings.id, set: value });
      await reevaluateAll(tx, input);
      return input;
    }),
  );

export const settingsRouter = { thresholds, updateThresholds };
