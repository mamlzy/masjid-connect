import { saveLocal, useLocalValue } from "@/lib/local-storage";

const STORAGE_KEY = "mc:verified-only";

/**
 * Pilihan "hanya terverifikasi" untuk Peta dan daftar Beranda, diingat di perangkat
 * dan sama di kedua tab.
 */
export function useVerifiedOnly() {
  const active = useLocalValue(STORAGE_KEY) === "1";
  return [active, (value: boolean) => saveLocal(STORAGE_KEY, value ? "1" : null)] as const;
}
