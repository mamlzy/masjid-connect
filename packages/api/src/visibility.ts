import { communityPhotos, lectures, speakers, users, exceptions, places } from "@workspace/db";
import { and, eq, inArray, isNull, sql, type AnyColumn, type SQL } from "drizzle-orm";

/**
 * Public visibility filters. Every public read path (map, detail, lists, search, My Lectures)
 * uses the constants in this file, so Rejected and Withdrawn data and Proposed data from On Hold
 * accounts disappear everywhere at once.
 */

/**
 * The only statuses the public sees. Filters list these instead of excluding the others, so a
 * new status is hidden until someone decides otherwise.
 */
export const PUBLIC_STATUSES = ["proposed", "verified"] as const;

export type PublicStatus = (typeof PUBLIC_STATUSES)[number];

/** For a row that is already loaded; does not check On Hold. */
export function isPublicStatus(status: string): status is PublicStatus {
  return (PUBLIC_STATUSES as readonly string[]).includes(status);
}

/**
 * Drops Proposed rows whose proposer is On Hold. Verified data stays
 * visible, since other accounts or an Admin have already vouched for it. Use it for any table
 * with `status` and `proposerId` columns.
 */
export function notOnHoldProposal(column: { status: AnyColumn; proposerId: AnyColumn }): SQL {
  return sql`NOT (${column.status} = 'proposed' AND EXISTS (
    SELECT 1 FROM ${users} WHERE ${users.id} = ${column.proposerId} AND ${users.onHold}
  ))`;
}

/**
 * KEPT_* is VISIBLE_* without the On Hold check: data that is public, or becomes public again
 * once an Admin restores its proposer. Only for deciding whether something is still in use,
 * never for showing data.
 */
const KEPT_PLACE = and(inArray(places.status, PUBLIC_STATUSES), eq(places.hidden, false))!;

/** Lectures that still count as using their Place, even while hidden by On Hold. */
export const KEPT_LECTURE = inArray(lectures.status, PUBLIC_STATUSES);

/** Like KEPT_LECTURE, at a Place that is kept too (the query must join `places`). */
export const KEPT_LECTURE_AND_PLACE = and(KEPT_LECTURE, KEPT_PLACE)!;

/** Exceptions that still count as using their substitute Speakers, even while hidden by On Hold. */
export const KEPT_EXCEPTION = inArray(exceptions.status, PUBLIC_STATUSES);

/**
 * Places that may be shown publicly: Proposed or Verified, not Proposed by an On Hold account,
 * and not hidden (e.g. gone from OSM at import time with no Lectures).
 */
export const VISIBLE_PLACE = and(KEPT_PLACE, notOnHoldProposal(places))!;

/**
 * Lectures that may be shown publicly: Proposed or Verified (not Rejected, Discontinued or
 * Withdrawn), and not Proposed by an On Hold account. Does not check the Place; see VISIBLE_LECTURE_AND_PLACE.
 */
export const VISIBLE_LECTURE = and(KEPT_LECTURE, notOnHoldProposal(lectures))!;

/** Lectures that may be shown publicly, at a Place that is also visible (the query must join `places`). */
export const VISIBLE_LECTURE_AND_PLACE = and(VISIBLE_LECTURE, VISIBLE_PLACE)!;

/**
 * Speakers that may be shown publicly: Proposed or Verified, not Proposed by an On Hold
 * account, and not merged into another Speaker. Also applies to the Speaker list of someone
 * else's Lecture.
 */
export const VISIBLE_SPEAKER = and(
  inArray(speakers.status, PUBLIC_STATUSES),
  notOnHoldProposal(speakers),
  isNull(speakers.mergedIntoId),
)!;

/**
 * Like VISIBLE_SPEAKER, but merged Speakers are read too. Only for paths that replace the old
 * id with `mergedIntoId ?? id` (see `speakerTarget`).
 */
export const VISIBLE_OR_MERGED_SPEAKER = and(
  inArray(speakers.status, PUBLIC_STATUSES),
  notOnHoldProposal(speakers),
)!;

/**
 * Exceptions that may be shown publicly: Proposed or Verified, and not Proposed by an On Hold
 * account. Does not check the Lecture; combine with VISIBLE_LECTURE_AND_PLACE when needed.
 */
export const VISIBLE_EXCEPTION = and(KEPT_EXCEPTION, notOnHoldProposal(exceptions))!;

/**
 * Community Photos that may be shown publicly: not removed by an Admin, and the uploader is
 * not On Hold. Unlike Proposed data, photos have no Verified status, so every photo from an
 * On Hold account is hidden until an Admin restores the account.
 */
export const VISIBLE_COMMUNITY_PHOTOS = and(
  eq(communityPhotos.status, "visible"),
  sql`NOT EXISTS (
    SELECT 1 FROM ${users} WHERE ${users.id} = ${communityPhotos.uploaderId} AND ${users.onHold}
  )`,
)!;

/** Status for public output: anything not yet Verified shows as Proposed. */
export function visibilityStatus(status: string): PublicStatus {
  return status === "verified" ? "verified" : "proposed";
}

/** A PostGIS geometry column (`x` = longitude, `y` = latitude) as `{ lat, lng }`. */
export function latLng(location: { x: number; y: number }): { lat: number; lng: number } {
  return { lat: location.y, lng: location.x };
}
