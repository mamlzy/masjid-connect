import { communityPhotos, confirmations, settings, users, type Db, type Tx } from "@workspace/db";
import { and, count, eq, inArray } from "drizzle-orm";

import { checkTargetBadges } from "../badge/contributions.ts";
import { announceVerified } from "../notification/verified.ts";
import type { PublicStatus } from "../visibility.ts";
import {
  TARGET_KINDS,
  REJECTED_SOURCES,
  CONFIRMATION_TARGETS,
  type TargetKind,
  type TargetRow,
  type ProposalStatus,
} from "./target.ts";

/** Verification thresholds (ADR 0005). The defaults apply until an Admin changes them. */
export interface Thresholds {
  /** Verified: at least this many correct Confirmations ... */
  confirmationThreshold: number;
  /** ... and a net score ≥ scoreThreshold. Rejected: net score ≤ −scoreThreshold. */
  scoreThreshold: number;
}

export const DEFAULT_THRESHOLD: Thresholds = { confirmationThreshold: 3, scoreThreshold: 3 };

/** An account with this many Rejected Proposals goes On Hold automatically. */
export const REJECTED_HOLD_LIMIT = 3;
/** An account with this many Community Photos removed by an Admin goes On Hold automatically. */
export const REMOVED_PHOTO_HOLD_LIMIT = 2;

export async function readThresholds(db: Db | Tx): Promise<Thresholds> {
  const [row] = await db
    .select({
      confirmationThreshold: settings.confirmationThreshold,
      scoreThreshold: settings.scoreThreshold,
    })
    .from(settings);
  return row ?? DEFAULT_THRESHOLD;
}

export interface ConfirmationCounts {
  correct: number;
  incorrect: number;
}

/**
 * Confirmation counts per target. Confirmations from On Hold accounts are not counted (their
 * submissions are hidden), but they are kept so they count again if an Admin restores the account.
 */
export async function countConfirmations(
  db: Db | Tx,
  kind: TargetKind,
  ids: string[],
): Promise<Map<string, ConfirmationCounts>> {
  const result = new Map(ids.map((id) => [id, { correct: 0, incorrect: 0 }]));
  if (!ids.length) return result;
  const rows = await db
    .select({ id: confirmations.targetId, value: confirmations.verdict, n: count() })
    .from(confirmations)
    .innerJoin(users, eq(confirmations.userId, users.id))
    .where(
      and(
        eq(confirmations.targetKind, kind),
        inArray(confirmations.targetId, ids),
        eq(users.onHold, false),
      ),
    )
    .groupBy(confirmations.targetId, confirmations.verdict);
  for (const r of rows) {
    const counts = result.get(r.id)!;
    if (r.value === "correct") counts.correct = r.n;
    else counts.incorrect = r.n;
  }
  return result;
}

/** Deletes every Confirmation on one item, because the data they were about has changed. */
export async function clearConfirmations(tx: Tx, kind: TargetKind, id: string): Promise<void> {
  await tx
    .delete(confirmations)
    .where(and(eq(confirmations.targetKind, kind), eq(confirmations.targetId, id)));
}

/** The status a Proposal reaches with these counts, or null if no threshold is met yet. */
export function statusFromCounts(
  counts: ConfirmationCounts,
  thresholds: Thresholds,
): "verified" | "rejected" | null {
  const score = counts.correct - counts.incorrect;
  if (counts.correct >= thresholds.confirmationThreshold && score >= thresholds.scoreThreshold)
    return "verified";
  if (score <= -thresholds.scoreThreshold) return "rejected";
  return null;
}

/**
 * Recounts one Proposal and moves its status once a threshold is met. Only Proposed rows
 * move; Verified and Rejected are final (an Admin can still change them).
 * Call inside a transaction, after the target row is locked.
 */
export async function evaluate(
  tx: Tx,
  kind: TargetKind,
  target: TargetRow,
  threshold?: Thresholds,
): Promise<PublicStatus | "rejected"> {
  if (target.status !== "proposed") return target.status;
  const counts = (await countConfirmations(tx, kind, [target.id])).get(target.id)!;
  const newStatus = statusFromCounts(counts, threshold ?? (await readThresholds(tx)));
  if (!newStatus) return target.status;
  await setStatus(tx, kind, target, newStatus);
  return newStatus;
}

/**
 * Sets a Proposal's status with its side effects: Speakers become Verified along with their
 * Lecture, the proposer gets a "Usulanmu Terverifikasi" notification, and a proposer with ≥3
 * Rejected Proposals goes On Hold. Withdrawn has none of these. Used by the Confirmation flow,
 * Admin approval, an Admin's own entries (`verifyAdminEntry`, which passes
 * `tellProposer: false`), and the proposer's withdrawal (`withdrawProposal`).
 */
export async function setStatus(
  tx: Tx,
  kind: TargetKind,
  target: { id: string; proposerId: string | null },
  status: ProposalStatus,
  { tellProposer = true }: { tellProposer?: boolean } = {},
): Promise<void> {
  const t = CONFIRMATION_TARGETS[kind];
  await t.saveStatus(tx, target.id, status);
  if (status === "verified") {
    await t.afterVerified?.(tx, target.id);
    if (tellProposer) await announceVerified(tx, kind, target);
  }
  if (status === "rejected" && target.proposerId) {
    await checkOnHold(tx, target.proposerId);
  }
  if (status === "verified" || status === "rejected") await checkTargetBadges(tx, kind, target);
}

/** Number of this User's Rejected Proposals, all kinds, all time. */
export async function rejectedCount(db: Db | Tx, userId: string): Promise<number> {
  let total = 0;
  for (const source of REJECTED_SOURCES) {
    const [r] = await db
      .select({ n: count() })
      .from(source)
      .where(and(eq(source.proposerId, userId), eq(source.status, "rejected")));
    total += r?.n ?? 0;
  }
  return total;
}

/** Number of this User's Community Photos removed by an Admin, all time. */
export async function removedPhotoCount(db: Db | Tx, userId: string): Promise<number> {
  const [r] = await db
    .select({ n: count() })
    .from(communityPhotos)
    .where(and(eq(communityPhotos.uploaderId, userId), eq(communityPhotos.status, "removed")));
  return r?.n ?? 0;
}

/**
 * Puts this User On Hold once their Rejected Proposals (≥3) or Community Photos removed by an
 * Admin (≥2) reach the limit. Anything before an Admin last restored the account does not
 * count.
 */
export async function checkOnHold(tx: Tx, userId: string): Promise<void> {
  const [account] = await tx
    .select({
      onHold: users.onHold,
      baseRejected: users.rejectedCountAtRestore,
      basePhotos: users.removedPhotoCountAtRestore,
    })
    .from(users)
    .where(eq(users.id, userId));
  if (!account || account.onHold) return;
  const overLimit =
    (await rejectedCount(tx, userId)) - account.baseRejected >= REJECTED_HOLD_LIMIT ||
    (await removedPhotoCount(tx, userId)) - account.basePhotos >= REMOVED_PHOTO_HOLD_LIMIT;
  if (!overLimit) return;
  await tx.update(users).set({ onHold: true, holdUpheld: false }).where(eq(users.id, userId));
}

/**
 * Recounts every Proposal that has Confirmations, e.g. after an Admin changes the thresholds,
 * so the new thresholds apply right away.
 */
export async function reevaluateAll(tx: Tx, threshold: Thresholds): Promise<void> {
  for (const kind of TARGET_KINDS) {
    const ids = (
      await tx
        .selectDistinct({ id: confirmations.targetId })
        .from(confirmations)
        .where(eq(confirmations.targetKind, kind))
    ).map((r) => r.id);
    if (!ids.length) continue;
    for (const target of await CONFIRMATION_TARGETS[kind].load(tx, ids, true)) {
      await evaluate(tx, kind, target, threshold);
    }
  }
}
