import { pushSubscriptions, notifications, users, type Db, type Tx } from "@workspace/db";
import type { NotificationKind } from "@workspace/db/notifications";
import { and, eq, exists, inArray, sql } from "drizzle-orm";

/** Satu notifikasi yang akan dikirim ke satu Pengguna. */
export interface NotificationCandidate {
  userId: string;
  kind: NotificationKind;
  /** Notifikasi dengan kunci yang sama untuk Pengguna yang sama hanya diantrekan sekali. */
  key: string;
  title: string;
  content: string;
  url: string;
  /** Lewat dari waktu ini, notifikasi tidak dikirim lagi. */
  expiresAt?: Date | null;
}

/**
 * Masukkan notifikasi ke antrean kirim. Dipanggil di dalam transaksi peristiwanya, jadi
 * ikut batal bila transaksinya batal; penjadwal mengirimnya setelah commit. Penerima
 * tanpa langganan push, atau yang mematikan jenis ini, dilewati.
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
  const muted = new Map(recipients.map((p) => [p.id, new Set(p.muted)]));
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
