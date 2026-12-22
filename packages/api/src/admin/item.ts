import { ORPCError } from "@orpc/server";
import { users, type Db, type Tx } from "@workspace/db";
import { and, count, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { REJECTED_SOURCES, type ProposalSource } from "../confirmation/target.ts";

/**
 * The Admin verification queue, generic per Proposal kind. The /admin page only reads
 * `QueueItem` (title, details, link, proposer, score), so a new Proposal kind only needs
 * one entry in `QUEUE`, with no change to the page.
 */

export const QueueProposerSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  /** The proposer's Proposal history (all kinds), to judge how trustworthy they are. */
  verified: z.number().int(),
  rejected: z.number().int(),
});
export type QueueProposer = z.infer<typeof QueueProposerSchema>;

export const QueueItemSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  /** Second line under the title (e.g. the Place name). */
  subtitle: z.string().nullable(),
  /** Context for the decision, shown as-is as a list of label: value. */
  details: z.array(z.object({ label: z.string(), value: z.string() })),
  /** Public page where this data can be seen (web path). */
  link: z.object({ label: z.string(), href: z.string() }).nullable(),
  proposer: QueueProposerSchema.nullable(),
  /** Confirmation counts; null for kinds that are not confirmed directly (Speaker). */
  confirmation: z.object({ correct: z.number().int(), incorrect: z.number().int() }).nullable(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type QueueItem = z.infer<typeof QueueItemSchema>;

export type Decision = "approve" | "reject";

export interface QueueKind {
  /** Kind name for the tab, e.g. "Kajian". */
  label: string;
  /** Number of Proposals awaiting a decision. */
  count(db: Db): Promise<number>;
  /** Pending Proposals, oldest first. */
  list(db: Db, limit: number): Promise<QueueItem[]>;
  /**
   * Approve (→ Verified) or reject (→ Rejected) one Proposal, with its side effects.
   * NOT_FOUND if it does not exist, CONFLICT if it is no longer Proposed.
   */
  decide(tx: Tx, id: string, decision: Decision): Promise<void>;
}

/** Proposer summaries for `QueueItem.proposer`, by id. */
export async function loadProposers(
  db: Db,
  ids: (string | null)[],
): Promise<Map<string, QueueProposer>> {
  const unique = [...new Set(ids.filter((id): id is string => id !== null))];
  const result = new Map<string, QueueProposer>();
  if (!unique.length) return result;
  for (const proposer of await db
    .select({ id: users.id, displayName: users.displayName })
    .from(users)
    .where(inArray(users.id, unique))) {
    result.set(proposer.id, { ...proposer, verified: 0, rejected: 0 });
  }
  for (const source of REJECTED_SOURCES) {
    const rows = await db
      .select({ id: source.proposerId, status: source.status, n: count() })
      .from(source)
      .where(
        and(inArray(source.proposerId, unique), inArray(source.status, ["verified", "rejected"])),
      )
      .groupBy(source.proposerId, source.status);
    for (const r of rows) {
      const proposer = result.get(r.id!);
      if (!proposer) continue;
      if (r.status === "verified") proposer.verified += r.n;
      else proposer.rejected += r.n;
    }
  }
  return result;
}

/**
 * Locks one Proposed row for an Admin decision. An Admin may decide any Proposal (including
 * those from On Hold accounts), but only while it is still Proposed.
 */
export async function proposalKey<T extends ProposalSource>(
  tx: Tx,
  table: T,
  id: string,
): Promise<{ id: string; proposerId: string | null }> {
  const [row] = await tx
    .select({ id: table.id, status: table.status, proposerId: table.proposerId })
    .from(table as ProposalSource)
    .where(eq(table.id, id))
    .for("update");
  if (!row) throw new ORPCError("NOT_FOUND", { message: "Usulan tidak ditemukan" });
  if (row.status !== "proposed") {
    throw new ORPCError("CONFLICT", { message: "Usulan ini sudah diputuskan atau ditarik" });
  }
  return row;
}
