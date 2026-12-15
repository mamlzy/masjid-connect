import { useSyncExternalStore } from "react";

/**
 * Nilai kecil di localStorage yang bisa dibaca reaktif (antar tab juga). Di server dan saat
 * hydration nilainya null. Gagal baca/tulis (mode privat, diblokir) dianggap kosong.
 */
const PERISTIWA = "mc:penyimpanan";

function baca(kunci: string): string | null {
  try {
    return localStorage.getItem(kunci);
  } catch {
    return null;
  }
}

export function simpanLokal(kunci: string, nilai: string | null) {
  try {
    if (nilai === null) localStorage.removeItem(kunci);
    else localStorage.setItem(kunci, nilai);
  } catch {
    // Penyimpanan tidak tersedia: pilihan hanya berlaku sampai halaman dimuat ulang.
  }
  window.dispatchEvent(new Event(PERISTIWA));
}

function berlangganan(ubah: () => void) {
  window.addEventListener("storage", ubah);
  window.addEventListener(PERISTIWA, ubah);
  return () => {
    window.removeEventListener("storage", ubah);
    window.removeEventListener(PERISTIWA, ubah);
  };
}

export function useNilaiLokal(kunci: string): string | null {
  return useSyncExternalStore(
    berlangganan,
    () => baca(kunci),
    () => null,
  );
}
