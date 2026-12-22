import { ORPCError } from "@orpc/server";
import { confirmationVerdict, confirmations, type Db, type Tx } from "@workspace/db";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { requireLogin, publicProcedure } from "../procedures.ts";
import { CORRECTABLE_KINDS, requireSeenRevision, RevisionSchema } from "../proposal/revision.ts";
import { PUBLIC_STATUSES } from "../visibility.ts";
import { TARGET_KINDS, CONFIRMATION_TARGETS, type TargetKind } from "./target.ts";
import { evaluate, countConfirmations } from "./verification.ts";

export const ConfirmationVerdictSchema = z.enum(confirmationVerdict.enumValues);
export const TargetKindSchema = z.enum(TARGET_KINDS);

/**
 * A Proposal's Confirmation state, as seen by the requesting User. It has no `revision`: that
 * must come with the content on screen, and this summary is loaded separately.
 */
export const ConfirmationSummarySchema = z.object({
  id: z.uuid(),
  status: z.enum([...PUBLIC_STATUSES, "rejected"]),
  /** Correct and incorrect Confirmation counts (On Hold accounts are not counted). */
  correct: z.number().int(),
  incorrect: z.number().int(),
  /** This User's Confirmation; null if they have not given one or are anonymous. */
  me: ConfirmationVerdictSchema.nullable(),
  /** This User is the proposer, so they cannot confirm. */
  myProposal: z.boolean(),
});

export type ConfirmationSummary = z.infer<typeof ConfirmationSummarySchema>;

const GiveInput = z.object({ id: z.uuid(), value: ConfirmationVerdictSchema });

/**
 * Gives or changes a Confirmation on someone else's Proposal. One Confirmation per User per
 * target; sending again replaces it. Once a threshold is met, the status moves right away
 * (Verified or Rejected). Decided data (Verified, including Places from OSM) no longer accepts
 * Confirmations, so the `watchful_eye` Badge only counts Confirmations given before the
 * decision. For a Lecture or Place, `revision` is the one that came with the content the User
 * sees; CONFLICT if its proposer corrected it since.
 */
const give = requireLogin
  .input(
    z.discriminatedUnion("kind", [
      GiveInput.extend({ kind: z.enum(CORRECTABLE_KINDS), revision: RevisionSchema }),
      GiveInput.extend({ kind: TargetKindSchema.exclude(CORRECTABLE_KINDS) }),
    ]),
  )
  .output(ConfirmationSummarySchema)
  .handler(async ({ input, context }) => {
    const now = context.clock.now();
    const userId = context.user.id;
    return context.db.transaction(async (tx) => {
      const [target] = await CONFIRMATION_TARGETS[input.kind].load(tx, [input.id], true);
      if (!target) throw new ORPCError("NOT_FOUND", { message: "Data tidak ditemukan" });
      if (target.proposerId === userId) {
        throw new ORPCError("FORBIDDEN", {
          message: "Kamu tidak bisa mengonfirmasi Usulanmu sendiri",
        });
      }
      if (target.status !== "proposed") {
        throw new ORPCError("CONFLICT", {
          message: "Data ini sudah Terverifikasi, tidak perlu Konfirmasi lagi",
        });
      }
      if ("revision" in input) await requireSeenRevision(tx, input, "konfirmasi");

      await tx
        .insert(confirmations)
        .values({
          targetKind: input.kind,
          targetId: input.id,
          userId,
          verdict: input.value,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [confirmations.targetKind, confirmations.targetId, confirmations.userId],
          set: { verdict: input.value, updatedAt: now },
        });

      const status = await evaluate(tx, input.kind, target);
      const [compact] = await summary(tx, input.kind, [{ ...target, status }], userId);
      return compact!;
    });
  });

/** Confirmation state for several items at once (e.g. every Proposal on a Place detail). */
const view = publicProcedure
  .input(z.object({ kind: TargetKindSchema, ids: z.array(z.uuid()).max(100) }))
  .output(z.array(ConfirmationSummarySchema))
  .handler(async ({ input, context }) => {
    if (!input.ids.length) return [];
    const targets = await CONFIRMATION_TARGETS[input.kind].load(context.db, input.ids);
    return summary(context.db, input.kind, targets, context.user?.id ?? null);
  });

async function summary(
  db: Db | Tx,
  kind: TargetKind,
  targets: { id: string; status: ConfirmationSummary["status"]; proposerId: string | null }[],
  userId: string | null,
): Promise<ConfirmationSummary[]> {
  const ids = targets.map((t) => t.id);
  const counts = await countConfirmations(db, kind, ids);
  const ownedByMe = new Map(
    userId && ids.length
      ? (
          await db
            .select({ id: confirmations.targetId, value: confirmations.verdict })
            .from(confirmations)
            .where(
              and(
                eq(confirmations.targetKind, kind),
                inArray(confirmations.targetId, ids),
                eq(confirmations.userId, userId),
              ),
            )
        ).map((r) => [r.id, r.value])
      : [],
  );
  return targets.map((t) => ({
    id: t.id,
    status: t.status,
    ...counts.get(t.id)!,
    me: ownedByMe.get(t.id) ?? null,
    myProposal: userId !== null && t.proposerId === userId,
  }));
}

export const confirmationRouter = { give, view };
