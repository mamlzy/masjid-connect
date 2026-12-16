import { userCacheName, userCachesToDelete, userCacheToRead } from "./offline";
import type { Outputs } from "./orpc";

/** `kajianku.offline`: everything needed to rebuild Kajianku with `susunKajianku`. */
export type OfflineMyLecturesData = Outputs["myLectures"]["offline"];

const KEY = "/__offline/my-lectures";

/** Cache Storage exists only in secure contexts (https, localhost). */
const available = () => typeof caches !== "undefined";

export async function saveMyLectures(data: OfflineMyLecturesData): Promise<void> {
  if (!available()) return;
  await clearUserData(data.userId);
  await (await caches.open(userCacheName(data.userId))).put(KEY, Response.json(data));
}

/** Stored data of the one Pengguna on this device, or null. */
export async function readMyLectures(): Promise<OfflineMyLecturesData | null> {
  if (!available()) return null;
  const name = userCacheToRead(await caches.keys());
  if (!name) return null;
  const res = await (await caches.open(name)).match(KEY);
  const data = res ? ((await res.json()) as OfflineMyLecturesData) : null;
  return data && userCacheName(data.userId) === name ? data : null;
}

/** Delete stored data of every Pengguna except `penggunaId` (null: all, e.g. on logout). */
export async function clearUserData(userId: string | null): Promise<void> {
  if (!available()) return;
  const names = userCachesToDelete(await caches.keys(), userId);
  await Promise.all(names.map((name) => caches.delete(name)));
}
