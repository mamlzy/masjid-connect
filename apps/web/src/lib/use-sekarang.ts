import { useSyncExternalStore } from "react";

/** Detak bersama untuk hitung mundur dan "sudah dimulai". */
const TICK_MS = 15_000;

let now = 0;
let timer: ReturnType<typeof setInterval> | undefined;
const listeners = new Set<() => void>();

function subscribe(update: () => void) {
  listeners.add(update);
  if (!timer) {
    now = Date.now();
    timer = setInterval(() => {
      now = Date.now();
      for (const f of listeners) f();
    }, TICK_MS);
  }
  return () => {
    listeners.delete(update);
    if (!listeners.size) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

/**
 * Waktu sekarang (ms), diperbarui tiap 15 detik. null di server dan saat hydration, jadi
 * tampilkan nilai dari server dulu.
 */
export function useNow(): number | null {
  return useSyncExternalStore(
    subscribe,
    () => now || null,
    () => null,
  );
}

/** "47 menit", "1 jam 12 menit". Dibulatkan ke atas supaya tidak pernah "0 menit". */
export function formatCountdown(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  const time = Math.floor(minutes / 60);
  if (!time) return `${minutes} menit`;
  return minutes % 60 ? `${time} jam ${minutes % 60} menit` : `${time} jam`;
}
