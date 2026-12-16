import { enqueueReminders } from "./reminders.ts";
import { sendQueue, type NotificationDeps } from "./send.ts";

export type { NotificationDeps };

/** Satu putaran penjadwal notifikasi: antrekan pengingat, lalu kirim antrean. */
export async function runScheduler(deps: NotificationDeps): Promise<void> {
  await enqueueReminders(deps);
  await sendQueue(deps);
}
