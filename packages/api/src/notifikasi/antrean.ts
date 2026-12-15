import { langgananPush, notifikasi, pengguna, type Db } from "@workspace/db";
import type { JenisNotifikasi } from "@workspace/db/notifikasi";
import { and, eq, exists, inArray, sql } from "drizzle-orm";

import type { Tx } from "../konfirmasi/target.ts";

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
    .select({ id: pengguna.id, mati: pengguna.notifikasiMati })
    .from(pengguna)
    .where(
      and(
        inArray(pengguna.id, ids),
        exists(
          db
            .select({ x: sql`1` })
            .from(langgananPush)
            .where(eq(langgananPush.penggunaId, pengguna.id)),
        ),
      ),
    );
  const mati = new Map(penerima.map((p) => [p.id, new Set(p.mati)]));
  const baris = daftar.filter((n) => mati.get(n.penggunaId)?.has(n.jenis) === false);
  if (!baris.length) return;
  await db
    .insert(notifikasi)
    .values(baris.map((n) => ({ ...n, berlakuSampai: n.berlakuSampai ?? null })))
    .onConflictDoNothing();
}
