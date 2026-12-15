import { useSyncExternalStore } from "react";

/** Detak bersama untuk hitung mundur dan "sudah dimulai". */
const DETAK_MS = 15_000;

let sekarang = 0;
let timer: ReturnType<typeof setInterval> | undefined;
const pendengar = new Set<() => void>();

function berlangganan(ubah: () => void) {
  pendengar.add(ubah);
  if (!timer) {
    sekarang = Date.now();
    timer = setInterval(() => {
      sekarang = Date.now();
      for (const f of pendengar) f();
    }, DETAK_MS);
  }
  return () => {
    pendengar.delete(ubah);
    if (!pendengar.size) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

/**
 * Waktu sekarang (ms), diperbarui tiap 15 detik. null di server dan saat hydration, jadi
 * tampilkan nilai dari server dulu.
 */
export function useSekarang(): number | null {
  return useSyncExternalStore(
    berlangganan,
    () => sekarang || null,
    () => null,
  );
}

/** "47 menit", "1 jam 12 menit". Dibulatkan ke atas supaya tidak pernah "0 menit". */
export function formatHitungMundur(ms: number): string {
  const menit = Math.max(1, Math.ceil(ms / 60_000));
  const jam = Math.floor(menit / 60);
  if (!jam) return `${menit} menit`;
  return menit % 60 ? `${jam} jam ${menit % 60} menit` : `${jam} jam`;
}
