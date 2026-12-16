import { pushSubscriptions, notifications, users, type Db, type Tx } from "@workspace/db";
import type { NotificationKind } from "@workspace/db/notifications";
import { and, eq, exists, inArray, sql } from "drizzle-orm";

/** One notification to send to one User. */
export interface NotificationCandidate {
  userId: string;
  kind: NotificationKind;
  /** Notifications with the same key for the same User are queued only once. */
  key: string;
  title: string;
  content: string;
  url: string;
  /** Past this time, the notification is no longer sent. */
  expiresAt?: Date | null;
}

/**
 * Adds notifications to the send queue. Called inside the triggering event's transaction,
 * so they roll back with it; the scheduler sends them after commit. Recipients without a
 * push subscription, or who muted this kind, are skipped.
 */
export async function enqueue(db: Db | Tx, list: NotificationCandidate[]): Promise<void> {
  if (!list.length) return;
  const ids = [...new Set(list.map((n) => n.userId))];
  const recipients = await db
    .select({ id: users.id, muted: users.mutedNotificationKinds })
    .from(users)
    .where(
      and(
        inArray(users.id, ids),
        exists(
          db
            .select({ x: sql`1` })
            .from(pushSubscriptions)
            .where(eq(pushSubscriptions.userId, users.id)),
        ),
      ),
    );
  const muted = new Map(recipients.map((recipient) => [recipient.id, new Set(recipient.muted)]));
  const rows = list.filter((n) => muted.get(n.userId)?.has(n.kind) === false);
  if (!rows.length) return;
  await db
    .insert(notifications)
    .values(
      rows.map((n) => ({
        userId: n.userId,
        kind: n.kind,
        dedupeKey: n.key,
        title: n.title,
        body: n.content,
        url: n.url,
        expiresAt: n.expiresAt ?? null,
      })),
    )
    .onConflictDoNothing();
}
