import { ORPCError } from "@orpc/server";
import { confirmations, type Db, type Tx } from "@workspace/db";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { requireLogin, publicProcedure } from "../procedures.ts";
import { TARGET_KINDS, CONFIRMATION_TARGETS, type TargetKind } from "./target.ts";
import { evaluate, countConfirmations } from "./verification.ts";

export const ConfirmationVerdictSchema = z.enum(["correct", "incorrect"]);
export const TargetKindSchema = z.enum(TARGET_KINDS);

/** Keadaan Konfirmasi sebuah Usulan, dilihat dari Pengguna yang meminta. */
export const ConfirmationSummarySchema = z.object({
  id: z.uuid(),
  status: z.enum(["proposed", "verified", "rejected"]),
  /** Jumlah Konfirmasi benar dan tidak sesuai (akun Ditahan tidak dihitung). */
  correct: z.number().int(),
  incorrect: z.number().int(),
  /** Konfirmasi milik Pengguna ini; null bila belum memberi atau anonim. */
  me: ConfirmationVerdictSchema.nullable(),
  /** Pengguna ini pengusulnya, jadi tidak bisa mengonfirmasi. */
  myProposal: z.boolean(),
});

export type ConfirmationSummary = z.infer<typeof ConfirmationSummarySchema>;

/**
 * Beri atau ubah Konfirmasi atas Usulan milik orang lain. Satu Konfirmasi per Pengguna
 * per target; mengirim lagi menggantinya. Bila ambang tercapai, statusnya langsung
 * berpindah (Terverifikasi atau Ditolak). Data yang sudah diputuskan (Terverifikasi,
 * termasuk Tempat dari OSM) tidak menerima Konfirmasi lagi, jadi Mata Jamaah hanya
 * menghitung Konfirmasi yang diberikan sebelum keputusan.
 */
const give = requireLogin
  .input(z.object({ kind: TargetKindSchema, id: z.uuid(), value: ConfirmationVerdictSchema }))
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

/** Keadaan Konfirmasi beberapa data sekaligus (misal semua Usulan di detail Tempat). */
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
