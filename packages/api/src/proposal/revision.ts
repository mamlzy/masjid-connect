import { ORPCError } from "@orpc/server";
import { lectures, places, type Tx } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";

import { clearConfirmations } from "../confirmation/verification.ts";

/**
 * Kinds whose proposer can correct a Proposal. Their rows have a `revision`: a client sends back
 * the one that came with the content on screen, so nobody confirms or decides content they did
 * not see.
 */
export const CORRECTABLE_KINDS = ["lecture", "place"] as const;
export type CorrectableKind = (typeof CORRECTABLE_KINDS)[number];

const TABLE = { lecture: lectures, place: places };

export const RevisionSchema = z.number().int().min(0);

/**
 * Throws CONFLICT if the Proposal was corrected after `seen`. `data.contentChanged` tells the
 * client to load the new content. The row must be locked, so it cannot change after this check.
 */
export async function requireSeenRevision(
  tx: Tx,
  { kind, id, revision: seen }: { kind: CorrectableKind; id: string; revision: number },
  /** What the person can do after checking the data, for the message. */
  action: "konfirmasi" | "putuskan",
): Promise<void> {
  const table = TABLE[kind];
  const [row] = await tx.select({ revision: table.revision }).from(table).where(eq(table.id, id));
  if (row?.revision === seen) return;
  const subject = action === "putuskan" ? "Usulan" : "Data";
  throw new ORPCError("CONFLICT", {
    message: `${subject} ini baru saja diperbaiki pengusulnya. Periksa lagi, lalu ${action}.`,
    data: { contentChanged: true },
  });
}

/**
 * Call after saving a correction, with the row still locked: Confirmations start again from
 * zero, and pages that still show the old content can no longer add one.
 */
export async function startNewRevision(tx: Tx, kind: CorrectableKind, id: string): Promise<void> {
  const table = TABLE[kind];
  await tx
    .update(table)
    .set({ revision: sql`${table.revision} + 1` })
    .where(eq(table.id, id));
  await clearConfirmations(tx, kind, id);
}
