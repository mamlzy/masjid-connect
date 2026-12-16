import { useSyncExternalStore } from "react";

/** Shared tick for countdowns and "already started". */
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
 * Current time (ms), updated every 15 seconds. null on the server and during hydration,
 * so show the server's value first.
 */
export function useNow(): number | null {
  return useSyncExternalStore(
    subscribe,
    () => now || null,
    () => null,
  );
}

/** "47 menit", "1 jam 12 menit". Rounded up so it is never "0 menit". */
export function formatCountdown(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  const time = Math.floor(minutes / 60);
  if (!time) return `${minutes} menit`;
  return minutes % 60 ? `${time} jam ${minutes % 60} menit` : `${time} jam`;
}
