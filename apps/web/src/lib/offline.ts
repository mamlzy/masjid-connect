import { pekanDari, type Tanggal } from "@workspace/jadwal";

/**
 * Rules for offline Kajianku data (pure; the browser side is in `offline-store.ts`).
 *
 * The `kajianku.offline` response is kept in Cache Storage, one cache per Pengguna. Only
 * the signed-in Pengguna's cache may exist: the others are deleted whenever the session is
 * known, and all of them on logout.
 */

const USER_CACHE_PREFIX = "mc-pengguna-";

export function userCacheName(penggunaId: string): string {
  return `${USER_CACHE_PREFIX}${penggunaId}`;
}

/** Data caches to delete when `penggunaId` is signed in (`null`: signed out, delete all). */
export function userCachesToDelete(existing: string[], penggunaId: string | null): string[] {
  const keep = penggunaId === null ? null : userCacheName(penggunaId);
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

export type KajiankuView =
  /** Signed in: live data from the API. */
  | "online"
  /** Session unknown and the network is down: show the stored data, marked as offline. */
  | "offline"
  | "signedOut"
  | "loading";

export function kajiankuView({
  saya,
  stored,
  offline,
  signedOutConfirmed,
}: {
  /** `profil.saya`: undefined while pending, null when the last answer was "no session". */
  saya: { id: string } | null | undefined;
  /** Stored offline data: undefined until read, null when there is none. */
  stored: { penggunaId: string } | null | undefined;
  /** The API can't be reached (browser offline, or the session check failed). */
  offline: boolean;
  /** The API itself answered "no session" while this page was open. */
  signedOutConfirmed: boolean;
}): KajiankuView {
  if (saya) return "online";
  if (saya === undefined || stored === undefined) return "loading";
  if (stored === null) return "signedOut";
  if (offline) return "offline";
  // The null session may come from an old cached shell: wait for the API to confirm it.
  return signedOutConfirmed ? "signedOut" : "loading";
}

/** The whole pekan containing `tanggal` is inside the stored range. */
export function pekanTersimpan(rentang: { dari: Tanggal; sampai: Tanggal }, tanggal: Tanggal) {
  const pekan = pekanDari(tanggal);
  return pekan[0]!.tanggal >= rentang.dari && pekan[6]!.tanggal <= rentang.sampai;
}
