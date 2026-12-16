import { enqueueReminders } from "./reminders.ts";
import { sendQueue, type NotificationDeps } from "./send.ts";

export type { NotificationDeps };

/** One run of the notification scheduler: queue Reminders, then send the queue. */
export async function runScheduler(deps: NotificationDeps): Promise<void> {
  await enqueueReminders(deps);
  await sendQueue(deps);
}
