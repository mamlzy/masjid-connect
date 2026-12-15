import { simpanLokal, useNilaiLokal } from "@/lib/penyimpanan-lokal";

const KUNCI = "mc:hanya-terverifikasi";

/**
 * Pilihan "hanya terverifikasi" untuk Peta dan daftar Beranda, diingat di perangkat
 * dan sama di kedua tab.
 */
export function useHanyaTerverifikasi() {
  const aktif = useNilaiLokal(KUNCI) === "1";
  return [aktif, (nilai: boolean) => simpanLokal(KUNCI, nilai ? "1" : null)] as const;
}
