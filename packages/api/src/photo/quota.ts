import { ORPCError } from "@orpc/server";
import { communityPhotos, type Db, type Tx } from "@workspace/db";
import { and, count, eq, gt, sql } from "drizzle-orm";

/** Community Photo limit per account per 24 hours (ADR 0005). Removed photos still count. */
export const DAILY_PHOTO_LIMIT = 5;

const ONE_DAY = 24 * 60 * 60_000;

export interface PhotoQuota {
  limit: number;
  used: number;
  remaining: number;
}

/** The User's Community Photo quota over the last 24 hours by the context clock. */
export async function countPhotoQuota(db: Db | Tx, userId: string, now: Date): Promise<PhotoQuota> {
  const since = new Date(now.getTime() - ONE_DAY);
  const [r] = await db
    .select({ n: count() })
    .from(communityPhotos)
    .where(and(eq(communityPhotos.uploaderId, userId), gt(communityPhotos.createdAt, since)));
  const used = r?.n ?? 0;
  return {
    limit: DAILY_PHOTO_LIMIT,
    used,
    remaining: Math.max(0, DAILY_PHOTO_LIMIT - used),
  };
}

/**
 * Ensures there is quota left for one photo. Call inside the transaction that saves it:
 * a per-User lock stops concurrent uploads from exceeding the limit.
 */
export async function usePhotoQuota(tx: Tx, userId: string, now: Date): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`photo:${userId}`}))`);
  const quota = await countPhotoQuota(tx, userId, now);
  if (quota.remaining > 0) return;
  throw new ORPCError("TOO_MANY_REQUESTS", {
    message: `Batas ${quota.limit} foto per hari sudah tercapai. Coba lagi besok.`,
  });
}
