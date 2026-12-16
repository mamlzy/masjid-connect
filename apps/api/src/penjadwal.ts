import { jalankanPenjadwal, type DepsNotifikasi } from "@workspace/api";

import { withSingleLock, LOCK_KEY } from "./kunci-tunggal.ts";

/**
 * Penjadwal notifikasi di dalam proses API (tanpa layanan cron luar, ADR 0001): tiap
 * `intervalMs` mengantrekan pengingat Sesi dan mengirim antrean push. Putaran tidak
 * pernah tumpang tindih. Jalankan satu proses API saja; advisory lock menjaga agar saat
 * rolling deploy (dua kontainer sebentar) hanya satu proses yang menjalankan putaran.
 */
export function startScheduler(deps: DepsNotifikasi, intervalMs = 60_000): () => void {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await withSingleLock(deps.db.$client, LOCK_KEY.notificationScheduler, () =>
        jalankanPenjadwal(deps),
      );
    } catch (error) {
      console.error("[penjadwal] putaran gagal", error);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void tick(), intervalMs);
  void tick();
  return () => clearInterval(timer);
}
