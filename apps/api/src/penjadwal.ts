import { jalankanPenjadwal, type DepsNotifikasi } from "@workspace/api";

import { denganKunciTunggal, KUNCI } from "./kunci-tunggal.ts";

/**
 * Penjadwal notifikasi di dalam proses API (tanpa layanan cron luar, ADR 0001): tiap
 * `intervalMs` mengantrekan pengingat Sesi dan mengirim antrean push. Putaran tidak
 * pernah tumpang tindih. Jalankan satu proses API saja; advisory lock menjaga agar saat
 * rolling deploy (dua kontainer sebentar) hanya satu proses yang menjalankan putaran.
 */
export function mulaiPenjadwal(deps: DepsNotifikasi, intervalMs = 60_000): () => void {
  let berjalan = false;
  const putaran = async () => {
    if (berjalan) return;
    berjalan = true;
    try {
      await denganKunciTunggal(deps.db.$client, KUNCI.penjadwalNotifikasi, () =>
        jalankanPenjadwal(deps),
      );
    } catch (error) {
      console.error("[penjadwal] putaran gagal", error);
    } finally {
      berjalan = false;
    }
  };
  const timer = setInterval(() => void putaran(), intervalMs);
  void putaran();
  return () => clearInterval(timer);
}
