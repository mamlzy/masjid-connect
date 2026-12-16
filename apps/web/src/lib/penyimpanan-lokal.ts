import { useSyncExternalStore } from "react";

/**
 * Nilai kecil di localStorage yang bisa dibaca reaktif (antar tab juga). Di server dan saat
 * hydration nilainya null. Gagal baca/tulis (mode privat, diblokir) dianggap kosong.
 */
const EVENT = "mc:penyimpanan";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function saveLocal(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Penyimpanan tidak tersedia: pilihan hanya berlaku sampai halaman dimuat ulang.
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(update: () => void) {
  window.addEventListener("storage", update);
  window.addEventListener(EVENT, update);
  return () => {
    window.removeEventListener("storage", update);
    window.removeEventListener(EVENT, update);
  };
}

export function useLocalValue(key: string): string | null {
  return useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
}
