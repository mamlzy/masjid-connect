import { pushSubscriptions, notifications, users } from "@workspace/db";
import { localDate, localTimeToInstant } from "@workspace/schedule";
import { and, asc, count, eq, gte, inArray } from "drizzle-orm";

import type { AppContext } from "../context.ts";

export type NotificationDeps = Pick<AppContext, "db" | "clock" | "pushSender">;

/** Paling banyak sekian notifikasi terkirim per Pengguna per hari (WIB). */
export const DAILY_NOTIFICATION_LIMIT = 3;

/** Jenis berprioritas rendah: bersama-sama hanya boleh memakai sebagian jatah harian. */
const LOW_PRIORITY = new Set(["verified", "new_lecture"]);
/**
 * Jatah harian untuk prioritas rendah. Sisanya (2) dicadangkan untuk Perubahan dan
 * pengingat, supaya Kajian baru di pagi hari tidak membuat Perubahan sore hari dilewati.
 */
export const LOW_PRIORITY_LIMIT = 1;

/**
 * Kirim semua notifikasi yang mengantre. Per Pengguna, urut prioritas (urutan enum
 * `jenis_notifikasi`: Perubahan > pengingat > Usulan Terverifikasi > Kajian baru), lalu
 * waktu masuk antrean. Batas per hari (WIB): 3 notifikasi, dan dari jumlah itu Usulan
 * Terverifikasi dan Kajian baru bersama-sama paling banyak 1. Yang melewati batas
 * dilewati, tidak ditunda ke esok hari. Langganan yang ditolak layanan push dihapus.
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
    ).map((p) => [p.id, new Set(p.muted)]),
  );
  const devices = new Map<string, (typeof pushSubscriptions.$inferSelect)[]>();
  for (const l of await db
    .select()
    .from(pushSubscriptions)
    .where(inArray(pushSubscriptions.userId, ids))) {
    devices.set(l.userId, [...(devices.get(l.userId) ?? []), l]);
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
        targets.map(async (l) => {
          const r = await pushSender.send(
            { endpoint: l.endpoint, keys: { p256dh: l.p256dh, auth: l.auth } },
            { title: n.title, body: n.body, url: n.url, tag: n.dedupeKey },
          );
          if (!r.ok && r.expired) {
            await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, l.endpoint));
            devices.set(
              n.userId,
              (devices.get(n.userId) ?? []).filter((x) => x.endpoint !== l.endpoint),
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
