import { weekOf, type DateOption } from "@workspace/schedule";

/**
 * Rules for offline Kajianku data (pure; the browser side is in `offline-store.ts`).
 *
 * The `kajianku.offline` response is kept in Cache Storage, one cache per Pengguna. Only
 * the signed-in Pengguna's cache may exist: the others are deleted whenever the session is
 * known, and all of them on logout.
 */

const USER_CACHE_PREFIX = "mc-pengguna-";

export function userCacheName(userId: string): string {
  return `${USER_CACHE_PREFIX}${userId}`;
}

/** Data caches to delete when `penggunaId` is signed in (`null`: signed out, delete all). */
export function userCachesToDelete(existing: string[], userId: string | null): string[] {
  const keep = userId === null ? null : userCacheName(userId);
  return existing.filter((name) => name.startsWith(USER_CACHE_PREFIX) && name !== keep);
}

/**
 * The data cache to read while the session can't be checked (offline). There should be
 * one at most; if there are several we can't tell whose device this is, so none is used.
 */
export function userCacheToRead(existing: string[]): string | null {
  const own = existing.filter((name) => name.startsWith(USER_CACHE_PREFIX));
  return own.length === 1 ? own[0]! : null;
}

export type MyLecturesView =
  /** Signed in: live data from the API. */
  | "online"
  /** Session unknown and the network is down: show the stored data, marked as offline. */
  | "offline"
  | "signedOut"
  | "loading";

export function myLecturesView({
  me,
  stored,
  offline,
  signedOutConfirmed,
}: {
  /** `profil.saya`: undefined while pending, null when the last answer was "no session". */
  me: { id: string } | null | undefined;
  /** Stored offline data: undefined until read, null when there is none. */
  stored: { userId: string } | null | undefined;
  /** The API can't be reached (browser offline, or the session check failed). */
  offline: boolean;
  /** The API itself answered "no session" while this page was open. */
  signedOutConfirmed: boolean;
}): MyLecturesView {
  if (me) return "online";
  if (me === undefined || stored === undefined) return "loading";
  if (stored === null) return "signedOut";
  if (offline) return "offline";
  // The null session may come from an old cached shell: wait for the API to confirm it.
  return signedOutConfirmed ? "signedOut" : "loading";
}

/** The whole pekan containing `tanggal` is inside the stored range. */
export function savedWeek(range: { from: DateOption; until: DateOption }, date: DateOption) {
  const week = weekOf(date);
  return week[0]!.date >= range.from && week[6]!.date <= range.until;
}
