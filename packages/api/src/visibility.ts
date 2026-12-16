import { communityPhotos, lectures, speakers, users, exceptions, places } from "@workspace/db";
import { and, eq, inArray, isNull, ne, sql, type AnyColumn, type SQL } from "drizzle-orm";

/**
 * Public visibility filters. Every public read path (map, detail, lists, search, My Lectures)
 * uses the constants in this file, so Rejected data and Proposed data from On Hold accounts
 * disappear everywhere at once.
 *
 * `notOnHoldProposal`: drops Proposed rows whose proposer is On Hold. Verified data stays
 * visible, since other accounts or an Admin have already vouched for it. Use it for any table
 * with `status` and `proposerId` columns.
 */
export function notOnHoldProposal(column: { status: AnyColumn; proposerId: AnyColumn }): SQL {
  return sql`NOT (${column.status} = 'proposed' AND EXISTS (
    SELECT 1 FROM ${users} WHERE ${users.id} = ${column.proposerId} AND ${users.onHold}
  ))`;
}

/**
 * Places that may be shown publicly: not Rejected, not Proposed by an On Hold account, and not
 * hidden (e.g. gone from OSM at import time with no Lectures).
 */
export const VISIBLE_PLACE = and(
  ne(places.status, "rejected"),
  notOnHoldProposal(places),
  eq(places.hidden, false),
)!;

/**
 * Lectures that may be shown publicly: Proposed or Verified (not Rejected/Discontinued), and
 * not Proposed by an On Hold account. Does not check the Place; see VISIBLE_LECTURE_AND_PLACE.
 */
export const VISIBLE_LECTURE = and(
  inArray(lectures.status, ["proposed", "verified"]),
  notOnHoldProposal(lectures),
)!;

/** Lectures that may be shown publicly, at a Place that is also visible (the query must join `places`). */
export const VISIBLE_LECTURE_AND_PLACE = and(VISIBLE_LECTURE, VISIBLE_PLACE)!;

/**
 * Speakers that may be shown publicly: not Rejected (by an Admin), not Proposed by an On Hold
 * account, and not merged into another Speaker. Also applies to the Speaker list of someone
 * else's Lecture.
 */
export const VISIBLE_SPEAKER = and(
  ne(speakers.status, "rejected"),
  notOnHoldProposal(speakers),
  isNull(speakers.mergedIntoId),
)!;

/**
 * Like VISIBLE_SPEAKER, but merged Speakers are read too. Only for paths that replace the old
 * id with `mergedIntoId ?? id` (see `speakerTarget`).
 */
export const VISIBLE_OR_MERGED_SPEAKER = and(
  ne(speakers.status, "rejected"),
  notOnHoldProposal(speakers),
)!;

/**
 * Exceptions that may be shown publicly: not Rejected and not Proposed by an On Hold account.
 * Does not check the Lecture; combine with VISIBLE_LECTURE_AND_PLACE when needed.
 */
export const VISIBLE_EXCEPTION = and(
  ne(exceptions.status, "rejected"),
  notOnHoldProposal(exceptions),
)!;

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
export function visibilityStatus(status: string): "proposed" | "verified" {
  return status === "verified" ? "verified" : "proposed";
}

/** A PostGIS geometry column (`x` = longitude, `y` = latitude) as `{ lat, lng }`. */
export function latLng(location: { x: number; y: number }): { lat: number; lng: number } {
  return { lat: location.y, lng: location.x };
}
