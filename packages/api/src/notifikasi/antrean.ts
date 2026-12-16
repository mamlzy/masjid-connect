import { pushSubscriptions, notifications, users, type Db, type Tx } from "@workspace/db";
import type { JenisNotifikasi } from "@workspace/db/notifikasi";
import { and, eq, exists, inArray, sql } from "drizzle-orm";

/** Satu notifikasi yang akan dikirim ke satu Pengguna. */
export interface CalonNotifikasi {
  penggunaId: string;
  jenis: JenisNotifikasi;
  /** Notifikasi dengan kunci yang sama untuk Pengguna yang sama hanya diantrekan sekali. */
  kunci: string;
  judul: string;
  isi: string;
  url: string;
  /** Lewat dari waktu ini, notifikasi tidak dikirim lagi. */
  berlakuSampai?: Date | null;
}

/**
 * Masukkan notifikasi ke antrean kirim. Dipanggil di dalam transaksi peristiwanya, jadi
 * ikut batal bila transaksinya batal; penjadwal mengirimnya setelah commit. Penerima
 * tanpa langganan push, atau yang mematikan jenis ini, dilewati.
 */
export async function antrekan(db: Db | Tx, daftar: CalonNotifikasi[]): Promise<void> {
  if (!daftar.length) return;
  const ids = [...new Set(daftar.map((n) => n.penggunaId))];
  const penerima = await db
    .select({ id: users.id, mati: users.mutedNotificationKinds })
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
  const mati = new Map(penerima.map((p) => [p.id, new Set(p.mati)]));
  const baris = daftar.filter((n) => mati.get(n.penggunaId)?.has(n.jenis) === false);
  if (!baris.length) return;
  await db
    .insert(notifications)
    .values(
      baris.map((n) => ({
        userId: n.penggunaId,
        kind: n.jenis,
        dedupeKey: n.kunci,
        title: n.judul,
        body: n.isi,
        url: n.url,
        expiresAt: n.berlakuSampai ?? null,
      })),
    )
    .onConflictDoNothing();
}
