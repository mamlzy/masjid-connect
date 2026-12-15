import { userCacheName, userCachesToDelete, userCacheToRead } from "./offline";
import type { Outputs } from "./orpc";

/** `kajianku.offline`: everything needed to rebuild Kajianku with `susunKajianku`. */
export type DataOfflineKajianku = Outputs["kajianku"]["offline"];

const KEY = "/__offline/kajianku";

/** Cache Storage exists only in secure contexts (https, localhost). */
const tersedia = () => typeof caches !== "undefined";

export async function simpanKajianku(data: DataOfflineKajianku): Promise<void> {
  if (!tersedia()) return;
  await hapusDataPengguna(data.penggunaId);
  await (await caches.open(userCacheName(data.penggunaId))).put(KEY, Response.json(data));
}

/** Stored data of the one Pengguna on this device, or null. */
export async function bacaKajianku(): Promise<DataOfflineKajianku | null> {
  if (!tersedia()) return null;
  const name = userCacheToRead(await caches.keys());
  if (!name) return null;
  const res = await (await caches.open(name)).match(KEY);
  const data = res ? ((await res.json()) as DataOfflineKajianku) : null;
  return data && userCacheName(data.penggunaId) === name ? data : null;
}

/** Delete stored data of every Pengguna except `penggunaId` (null: all, e.g. on logout). */
export async function hapusDataPengguna(penggunaId: string | null): Promise<void> {
  if (!tersedia()) return;
  const names = userCachesToDelete(await caches.keys(), penggunaId);
  await Promise.all(names.map((name) => caches.delete(name)));
}
