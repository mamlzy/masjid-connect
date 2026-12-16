import { runScheduler, type NotificationDeps } from "@workspace/api";

import { withSingleLock, LOCK_KEY } from "./single-lock.ts";

/**
 * Notification scheduler inside the API process (no external cron service, ADR 0001): every
 * `intervalMs` it queues Occurrence reminders and sends the push queue. Ticks never
 * overlap. Run a single API process; the advisory lock makes sure that during a rolling
 * deploy (two containers for a moment) only one process runs the tick.
 */
export function startScheduler(deps: NotificationDeps, intervalMs = 60_000): () => void {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await withSingleLock(deps.db.$client, LOCK_KEY.notificationScheduler, () =>
        runScheduler(deps),
      );
    } catch (error) {
      console.error("[scheduler] tick failed", error);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void tick(), intervalMs);
  void tick();
  return () => clearInterval(timer);
}
