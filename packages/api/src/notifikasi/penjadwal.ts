import { sendQueue, type NotificationDeps } from "./kirim.ts";
import { enqueueReminders } from "./pengingat.ts";

export type { NotificationDeps as DepsNotifikasi };

/** Satu putaran penjadwal notifikasi: antrekan pengingat, lalu kirim antrean. */
export async function runScheduler(deps: NotificationDeps): Promise<void> {
  await enqueueReminders(deps);
  await sendQueue(deps);
}
