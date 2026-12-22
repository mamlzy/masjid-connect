import { pushSubscriptions, notifications, users } from "@workspace/db";
import { localDate, localTimeToInstant } from "@workspace/schedule";
import { and, asc, count, eq, gte, inArray } from "drizzle-orm";

import type { AppContext } from "../context.ts";

export type NotificationDeps = Pick<AppContext, "db" | "clock" | "pushSender">;

/** At most this many notifications are sent per User per day (WIB). */
export const DAILY_NOTIFICATION_LIMIT = 3;

/** Low-priority kinds: together they may only use part of the daily quota. */
const LOW_PRIORITY = new Set(["verified", "new_lecture"]);
/**
 * Daily quota for low priority. The rest (2) is reserved for Exceptions, schedule changes and Reminders, so
 * a new Lecture in the morning does not cause an Exception in the afternoon to be skipped.
 */
export const LOW_PRIORITY_LIMIT = 1;

/**
 * Sends every queued notification. Per User, ordered by priority (the order of the
 * `notification_kind` enum: Exception > schedule change > Reminder > Proposal Verified >
 * new Lecture), then by time queued. Daily limit (WIB): 3 notifications, of which Proposal
 * Verified and new Lecture together take at most 1. Notifications over the limit are skipped,
 * not deferred to the next day. Subscriptions rejected by the push service are deleted.
 */
export async function sendQueue({ db, clock, pushSender }: NotificationDeps): Promise<void> {
  const queued = await db
    .select()
    .from(notifications)
    .where(eq(notifications.status, "queued"))
    .orderBy(asc(notifications.userId), asc(notifications.kind), asc(notifications.createdAt));
  if (!queued.length) return;

  const now = clock.now();
  const startOfDay = localTimeToInstant(localDate(now, "WIB"), "00:00", "WIB");
  const ids = [...new Set(queued.map((n) => n.userId))];

  const seen = new Map<string, number>();
  const alreadyLow = new Map<string, number>();
  for (const r of await db
    .select({ id: notifications.userId, kind: notifications.kind, n: count() })
    .from(notifications)
    .where(
      and(
        inArray(notifications.userId, ids),
        eq(notifications.status, "sent"),
        gte(notifications.processedAt, startOfDay),
      ),
    )
    .groupBy(notifications.userId, notifications.kind)) {
    seen.set(r.id, (seen.get(r.id) ?? 0) + r.n);
    if (LOW_PRIORITY.has(r.kind)) alreadyLow.set(r.id, (alreadyLow.get(r.id) ?? 0) + r.n);
  }
  const muted = new Map(
    (
      await db
        .select({ id: users.id, muted: users.mutedNotificationKinds })
        .from(users)
        .where(inArray(users.id, ids))
    ).map((recipient) => [recipient.id, new Set(recipient.muted)]),
  );
  const devices = new Map<string, (typeof pushSubscriptions.$inferSelect)[]>();
  for (const subscription of await db
    .select()
    .from(pushSubscriptions)
    .where(inArray(pushSubscriptions.userId, ids))) {
    devices.set(subscription.userId, [...(devices.get(subscription.userId) ?? []), subscription]);
  }

  for (const n of queued) {
    const sentToday = seen.get(n.userId) ?? 0;
    const low = LOW_PRIORITY.has(n.kind);
    const lowCount = alreadyLow.get(n.userId) ?? 0;
    const skip =
      (n.expiresAt !== null && n.expiresAt <= now) ||
      muted.get(n.userId)?.has(n.kind) !== false ||
      sentToday >= DAILY_NOTIFICATION_LIMIT ||
      (low && lowCount >= LOW_PRIORITY_LIMIT);

    let status: "sent" | "skipped" | "failed" = "skipped";
    if (!skip) {
      const targets = devices.get(n.userId) ?? [];
      const result = await Promise.all(
        targets.map(async (subscription) => {
          const r = await pushSender.send(
            {
              endpoint: subscription.endpoint,
              keys: { p256dh: subscription.p256dh, auth: subscription.auth },
            },
            { title: n.title, body: n.body, url: n.url, tag: n.dedupeKey },
          );
          if (!r.ok && r.expired) {
            await db
              .delete(pushSubscriptions)
              .where(eq(pushSubscriptions.endpoint, subscription.endpoint));
            devices.set(
              n.userId,
              (devices.get(n.userId) ?? []).filter((x) => x.endpoint !== subscription.endpoint),
            );
          }
          return r.ok;
        }),
      );
      status = result.some(Boolean) ? "sent" : "failed";
      if (status === "sent") {
        seen.set(n.userId, sentToday + 1);
        if (low) alreadyLow.set(n.userId, lowCount + 1);
      }
    }
    await db
      .update(notifications)
      .set({ status, processedAt: now })
      .where(eq(notifications.id, n.id));
  }
}
