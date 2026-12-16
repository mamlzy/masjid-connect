import { saveLocal, useLocalValue } from "@/lib/penyimpanan-lokal";

const LOCK_KEY = "mc:hanya-terverifikasi";

/**
 * Pilihan "hanya terverifikasi" untuk Peta dan daftar Beranda, diingat di perangkat
 * dan sama di kedua tab.
 */
export function useVerifiedOnly() {
  const active = useLocalValue(LOCK_KEY) === "1";
  return [active, (value: boolean) => saveLocal(LOCK_KEY, value ? "1" : null)] as const;
}
