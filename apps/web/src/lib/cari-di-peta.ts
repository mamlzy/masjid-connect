import type { Outputs } from "@/lib/orpc";

import { aksiPilih, type HasilCariLokasi } from "./cari-lokasi";
import type { FokusPeta } from "./peta/fokus";

/** Isi sheet ringkasan Tempat di Peta: dari pin yang diketuk, atau dari hasil pencarian. */
export type IsiRingkasan = Pick<
  Outputs["peta"]["tempat"]["tempat"][number],
  "id" | "jenis" | "nama" | "alamat" | "lokasi" | "status"
>;

/** Yang dilakukan halaman Peta saat hasil pencarian dipilih. */
export interface PilihanPeta {
  fokus: FokusPeta;
  /** Ringkasan yang dibuka, atau null supaya sheet kembali ke "Daftar di area ini". */
  ringkasan: IsiRingkasan | null;
}

/**
 * Tempat: terbang ke sana dan buka ringkasannya, sama seperti mengetuk pin. Ringkasan diisi
 * dari hasil pencarian, jadi tidak bergantung pada pin yang sedang dimuat di layer peta.
 * Alamat: hanya menggerakkan peta; daftar di sheet mengikuti area baru.
 */
export function pilihanPeta(hasil: HasilCariLokasi): PilihanPeta {
  const { fokus } = aksiPilih(hasil);
  if (hasil.jenis === "alamat") return { fokus, ringkasan: null };
  const { id, jenis, nama, alamat, lokasi, status } = hasil.tempat;
  return { fokus, ringkasan: { id, jenis, nama, alamat, lokasi, status } };
}
