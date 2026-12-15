import { jalankanPenjadwal, type DepsNotifikasi } from "@workspace/api";

/**
 * Penjadwal notifikasi di dalam proses API (tanpa layanan cron luar, ADR 0001): tiap
 * `intervalMs` mengantrekan pengingat Sesi dan mengirim antrean push. Putaran tidak
 * pernah tumpang tindih. Jalankan satu proses API saja, atau dua proses bisa mengirim
 * notifikasi yang sama dua kali.
 */
export function mulaiPenjadwal(deps: DepsNotifikasi, intervalMs = 60_000): () => void {
  let berjalan = false;
  const putaran = async () => {
    if (berjalan) return;
    berjalan = true;
    try {
      await jalankanPenjadwal(deps);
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
