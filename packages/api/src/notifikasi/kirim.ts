import { pushSubscriptions, notifications, users } from "@workspace/db";
import { tanggalLokal, waktuLokalKeInstan } from "@workspace/jadwal";
import { and, asc, count, eq, gte, inArray } from "drizzle-orm";

import type { AppContext } from "../context.ts";

export type DepsNotifikasi = Pick<AppContext, "db" | "clock" | "pushSender">;

/** Paling banyak sekian notifikasi terkirim per Pengguna per hari (WIB). */
export const BATAS_NOTIFIKASI_HARIAN = 3;

/** Jenis berprioritas rendah: bersama-sama hanya boleh memakai sebagian jatah harian. */
const PRIORITAS_RENDAH = new Set(["verified", "new_lecture"]);
/**
 * Jatah harian untuk prioritas rendah. Sisanya (2) dicadangkan untuk Perubahan dan
 * pengingat, supaya Kajian baru di pagi hari tidak membuat Perubahan sore hari dilewati.
 */
export const BATAS_PRIORITAS_RENDAH = 1;

/**
 * Kirim semua notifikasi yang mengantre. Per Pengguna, urut prioritas (urutan enum
 * `jenis_notifikasi`: Perubahan > pengingat > Usulan Terverifikasi > Kajian baru), lalu
 * waktu masuk antrean. Batas per hari (WIB): 3 notifikasi, dan dari jumlah itu Usulan
 * Terverifikasi dan Kajian baru bersama-sama paling banyak 1. Yang melewati batas
 * dilewati, tidak ditunda ke esok hari. Langganan yang ditolak layanan push dihapus.
 */
export async function kirimAntrean({ db, clock, pushSender }: DepsNotifikasi): Promise<void> {
  const antre = await db
    .select()
    .from(notifications)
    .where(eq(notifications.status, "queued"))
    .orderBy(asc(notifications.userId), asc(notifications.kind), asc(notifications.createdAt));
  if (!antre.length) return;

  const sekarang = clock.now();
  const awalHari = waktuLokalKeInstan(tanggalLokal(sekarang, "WIB"), "00:00", "WIB");
  const ids = [...new Set(antre.map((n) => n.userId))];

  const sudah = new Map<string, number>();
  const sudahRendah = new Map<string, number>();
  for (const r of await db
    .select({ id: notifications.userId, jenis: notifications.kind, n: count() })
    .from(notifications)
    .where(
      and(
        inArray(notifications.userId, ids),
        eq(notifications.status, "sent"),
        gte(notifications.processedAt, awalHari),
      ),
    )
    .groupBy(notifications.userId, notifications.kind)) {
    sudah.set(r.id, (sudah.get(r.id) ?? 0) + r.n);
    if (PRIORITAS_RENDAH.has(r.jenis)) sudahRendah.set(r.id, (sudahRendah.get(r.id) ?? 0) + r.n);
  }
  const mati = new Map(
    (
      await db
        .select({ id: users.id, mati: users.mutedNotificationKinds })
        .from(users)
        .where(inArray(users.id, ids))
    ).map((p) => [p.id, new Set(p.mati)]),
  );
  const perangkat = new Map<string, (typeof pushSubscriptions.$inferSelect)[]>();
  for (const l of await db
    .select()
    .from(pushSubscriptions)
    .where(inArray(pushSubscriptions.userId, ids))) {
    perangkat.set(l.userId, [...(perangkat.get(l.userId) ?? []), l]);
  }

  for (const n of antre) {
    const jumlah = sudah.get(n.userId) ?? 0;
    const rendah = PRIORITAS_RENDAH.has(n.kind);
    const jumlahRendah = sudahRendah.get(n.userId) ?? 0;
    const lewati =
      (n.expiresAt !== null && n.expiresAt <= sekarang) ||
      mati.get(n.userId)?.has(n.kind) !== false ||
      jumlah >= BATAS_NOTIFIKASI_HARIAN ||
      (rendah && jumlahRendah >= BATAS_PRIORITAS_RENDAH);

    let status: "sent" | "skipped" | "failed" = "skipped";
    if (!lewati) {
      const target = perangkat.get(n.userId) ?? [];
      const hasil = await Promise.all(
        target.map(async (l) => {
          const r = await pushSender.send(
            { endpoint: l.endpoint, keys: { p256dh: l.p256dh, auth: l.auth } },
            { title: n.title, body: n.body, url: n.url, tag: n.dedupeKey },
          );
          if (!r.ok && r.expired) {
            await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, l.endpoint));
            perangkat.set(
              n.userId,
              (perangkat.get(n.userId) ?? []).filter((x) => x.endpoint !== l.endpoint),
            );
          }
          return r.ok;
        }),
      );
      status = hasil.some(Boolean) ? "sent" : "failed";
      if (status === "sent") {
        sudah.set(n.userId, jumlah + 1);
        if (rendah) sudahRendah.set(n.userId, jumlahRendah + 1);
      }
    }
    await db
      .update(notifications)
      .set({ status, processedAt: sekarang })
      .where(eq(notifications.id, n.id));
  }
}
