import { ORPCError } from "@orpc/server";
import {
  communityPhotos,
  lectures,
  lectureStatus,
  speakers,
  users,
  places,
  type Db,
  type Tx,
} from "@workspace/db";
import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { REJECTED_SOURCES } from "../confirmation/target.ts";
import {
  readThresholds,
  reevaluateAll,
  rejectedCount,
  removedPhotoCount,
} from "../confirmation/verification.ts";

/** How many recent Proposals to show per On Hold account. */
const RECENT_PROPOSAL_LIMIT = 5;

export const OnHoldAccountSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  /** An Admin has reviewed the account and upheld its status. */
  upheld: z.boolean(),
  /** This account's Proposals of every kind, by status. Withdrawn ones are not counted. */
  proposal: z.object({
    pending: z.number().int(),
    verified: z.number().int(),
    rejected: z.number().int(),
  }),
  /** This account's Community Photos removed by an Admin, all time. */
  removedPhotos: z.number().int(),
  recentProposals: z.array(
    z.object({
      kind: z.enum(["lecture", "place", "speaker"]),
      title: z.string(),
      status: z.enum(lectureStatus.enumValues),
    }),
  ),
});
export type OnHoldAccount = z.infer<typeof OnHoldAccountSchema>;

/** On Hold accounts: unreviewed first, then by name. */
export async function listOnHoldAccounts(db: Db): Promise<OnHoldAccount[]> {
  const accounts = await db
    .select({
      id: users.id,
      displayName: users.displayName,
      upheld: users.holdUpheld,
    })
    .from(users)
    .where(eq(users.onHold, true))
    .orderBy(asc(users.holdUpheld), asc(users.displayName), asc(users.id));
  if (!accounts.length) return [];
  const ids = accounts.map((account) => account.id);

  const countsByUser = new Map(ids.map((id) => [id, { pending: 0, verified: 0, rejected: 0 }]));
  for (const source of REJECTED_SOURCES) {
    const rows = await db
      .select({ id: source.proposerId, status: source.status, n: count() })
      .from(source)
      .where(inArray(source.proposerId, ids))
      .groupBy(source.proposerId, source.status);
    for (const r of rows) {
      const counts = countsByUser.get(r.id!)!;
      if (r.status === "proposed") counts.pending += r.n;
      else if (r.status === "verified") counts.verified += r.n;
      else if (r.status === "rejected") counts.rejected += r.n;
    }
  }

  const removedPhotos = new Map(
    (
      await db
        .select({ id: communityPhotos.uploaderId, n: count() })
        .from(communityPhotos)
        .where(and(inArray(communityPhotos.uploaderId, ids), eq(communityPhotos.status, "removed")))
        .groupBy(communityPhotos.uploaderId)
    ).map((r) => [r.id, r.n]),
  );

  const latest = await Promise.all(
    accounts.map(async (account) => {
      const source = await Promise.all([
        db
          .select({
            title: lectures.title,
            status: lectures.status,
            createdAt: lectures.createdAt,
          })
          .from(lectures)
          .where(eq(lectures.proposerId, account.id))
          .orderBy(desc(lectures.createdAt))
          .limit(RECENT_PROPOSAL_LIMIT)
          .then((r) => r.map((x) => ({ ...x, kind: "lecture" as const }))),
        db
          .select({ title: places.name, status: places.status, createdAt: places.createdAt })
          .from(places)
          .where(eq(places.proposerId, account.id))
          .orderBy(desc(places.createdAt))
          .limit(RECENT_PROPOSAL_LIMIT)
          .then((r) => r.map((x) => ({ ...x, kind: "place" as const }))),
        db
          .select({
            title: speakers.name,
            status: speakers.status,
            createdAt: speakers.createdAt,
          })
          .from(speakers)
          .where(eq(speakers.proposerId, account.id))
          .orderBy(desc(speakers.createdAt))
          .limit(RECENT_PROPOSAL_LIMIT)
          .then((r) => r.map((x) => ({ ...x, kind: "speaker" as const }))),
      ]);
      return source
        .flat()
        .toSorted((x, y) => y.createdAt.getTime() - x.createdAt.getTime())
        .slice(0, RECENT_PROPOSAL_LIMIT)
        .map(({ kind, title, status }) => ({ kind, title, status }));
    }),
  );

  return accounts.map((account, i) => ({
    ...account,
    proposal: countsByUser.get(account.id)!,
    removedPhotos: removedPhotos.get(account.id) ?? 0,
    recentProposals: latest[i]!,
  }));
}

async function onHoldAccountKey(tx: Tx, userId: string): Promise<void> {
  const [row] = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.onHold, true)))
    .for("update");
  if (!row) throw new ORPCError("NOT_FOUND", { message: "Akun Ditahan tidak ditemukan" });
}

/**
 * Restores an On Hold account: its submissions and Confirmations count again. Rejected
 * Proposals and removed photos up to now no longer count toward the On Hold rule, so the
 * account only goes On Hold again after three more Rejected or two more removed photos.
 */
export async function restoreAccount(tx: Tx, userId: string): Promise<void> {
  await onHoldAccountKey(tx, userId);
  await tx
    .update(users)
    .set({
      onHold: false,
      holdUpheld: false,
      rejectedCountAtRestore: await rejectedCount(tx, userId),
      removedPhotoCountAtRestore: await removedPhotoCount(tx, userId),
    })
    .where(eq(users.id, userId));
  // Its Confirmations count again, so Proposals that now meet the threshold move right away.
  await reevaluateAll(tx, await readThresholds(tx));
}

/** Upholds On Hold status: the account stays On Hold and is marked as reviewed. */
export async function upholdAccount(tx: Tx, userId: string): Promise<void> {
  await onHoldAccountKey(tx, userId);
  await tx.update(users).set({ holdUpheld: true }).where(eq(users.id, userId));
}
