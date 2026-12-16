import { index, pgEnum, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

import { NOTIFICATION_KINDS } from "../notifikasi.ts";
import { users } from "./pengguna.ts";

const at = (name: string) => timestamp(name, { withTimezone: true });

export const notificationKind = pgEnum("notification_kind", NOTIFICATION_KINDS);
export const notificationStatus = pgEnum("notification_status", [
  /** Waiting for the scheduler to send it. */
  "queued",
  /** Reached at least one device; counts towards the daily limit. */
  "sent",
  /** Not sent: daily limit, kind turned off, or no longer relevant. */
  "skipped",
  /** Every device refused or could not be reached. */
  "failed",
]);

/** Web Push subscription of one device (browser) owned by a User. */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    endpoint: text("endpoint").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [index("push_subscriptions_user_idx").on(t.userId)],
);

/**
 * Notification for one User: the send queue (outbox) and the log for the daily limit.
 * Written inside its event's transaction, sent by the scheduler after commit.
 * `dedupeKey` stops the same notification twice (e.g. the reminder for one Occurrence).
 */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: notificationKind("kind").notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    /** Web path, e.g. `/kajian/<id>`. */
    url: text("url").notNull(),
    status: notificationStatus("status").notNull().default("queued"),
    /** After this time the notification is useless (e.g. the Occurrence has started). */
    expiresAt: at("expires_at"),
    /** Only for queue order; the daily limit uses `processedAt` (context clock). */
    createdAt: at("created_at").notNull().defaultNow(),
    processedAt: at("processed_at"),
  },
  (t) => [
    unique("notifications_user_dedupe_key").on(t.userId, t.dedupeKey),
    index("notifications_status_idx").on(t.status),
    index("notifications_user_processed_idx").on(t.userId, t.processedAt),
  ],
);
