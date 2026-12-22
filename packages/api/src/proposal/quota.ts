import { ORPCError } from "@orpc/server";
import {
  lectures,
  speakers,
  exceptions,
  places,
  editProposals,
  type Db,
  type Tx,
} from "@workspace/db";
import { and, count, eq, gt, sql } from "drizzle-orm";

import { isAdmin, type User } from "../context.ts";

/** Proposal limit per 24 hours, all kinds combined (ADR 0005). */
export const DAILY_PROPOSAL_LIMIT = 20;
/** Limit for accounts younger than 24 hours. */
export const NEW_ACCOUNT_PROPOSAL_LIMIT = 5;

const ONE_DAY = 24 * 60 * 60_000;

/**
 * Tables whose rows are proposals owned by `proposerId`. A ticket that adds a kind of
 * proposal (Exception, Edit Proposal) adds its table here and calls `useProposalQuota`
 * before saving. Every table must set `createdAt` from `context.clock`, not a database
 * default.
 */
const PROPOSAL_SOURCES = [lectures, speakers, places, exceptions, editProposals];

export interface ProposalQuota {
  /** Null for an Admin: no limit. */
  limit: number | null;
  used: number;
  /** Null for an Admin: no limit. */
  remaining: number | null;
  /** Account younger than 24 hours, so its limit is lower. */
  newAccount: boolean;
}

/** The User's proposal quota over the last 24 hours by the context clock. */
export async function countProposalQuota(
  db: Db | Tx,
  user: User,
  now: Date,
): Promise<ProposalQuota> {
  const used = await countProposals(db, user, now);
  if (isAdmin(user)) return { limit: null, used, remaining: null, newAccount: false };
  const { limit, newAccount } = userLimit(user, now);
  return { limit, used, remaining: Math.max(0, limit - used), newAccount };
}

/**
 * Ensures the User still has quota for `amount` new proposals. Call inside the same
 * transaction that saves them: a per-User lock stops two concurrent requests from
 * exceeding the limit. Throws TOO_MANY_REQUESTS if the quota is not enough. An Admin is
 * never blocked.
 */
export async function useProposalQuota(
  tx: Tx,
  user: User,
  now: Date,
  amount: number,
): Promise<void> {
  if (isAdmin(user)) return;
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`proposal:${user.id}`}))`);
  const { limit, newAccount } = userLimit(user, now);
  if ((await countProposals(tx, user, now)) + amount <= limit) return;
  throw new ORPCError("TOO_MANY_REQUESTS", {
    message: newAccount
      ? `Akun baru dibatasi ${limit} Usulan per hari. Coba lagi besok.`
      : `Batas ${limit} Usulan per hari sudah tercapai. Coba lagi besok.`,
  });
}

/** The daily limit of a User who is not an Admin. */
function userLimit(user: User, now: Date): { limit: number; newAccount: boolean } {
  const newAccount = now.getTime() - user.createdAt.getTime() < ONE_DAY;
  return { limit: newAccount ? NEW_ACCOUNT_PROPOSAL_LIMIT : DAILY_PROPOSAL_LIMIT, newAccount };
}

/** How many proposals of all kinds the User made in the last 24 hours. */
async function countProposals(db: Db | Tx, user: User, now: Date): Promise<number> {
  const since = new Date(now.getTime() - ONE_DAY);
  // Sequential: `db` may be a transaction, which has only one connection.
  let used = 0;
  for (const source of PROPOSAL_SOURCES) {
    const [r] = await db
      .select({ n: count() })
      .from(source)
      .where(and(eq(source.proposerId, user.id), gt(source.createdAt, since)));
    used += r?.n ?? 0;
  }
  return used;
}
