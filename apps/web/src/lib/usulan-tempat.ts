import type { SaranTempat } from "./cari-peta";
import type { Inputs, Outputs } from "./orpc";

export type JenisTempat = Inputs["tempat"]["usulkan"]["jenis"];
export type TempatMirip = Outputs["tempat"]["cekDuplikat"][number];

export interface IsianTempat {
  jenis: JenisTempat | null;
  nama: string;
  patokan: string;
}

export const ISIAN_TEMPAT_AWAL: IsianTempat = { jenis: null, nama: "", patokan: "" };

/**
 * Isian setelah memilih masjid/musholla OSM di kotak pencarian. Nama dan Jenis diisi
 * dari saran kalau masih kosong, atau kalau masih persis hasil saran sebelumnya
 * (`saranSebelumnya`), supaya memilih masjid lain mengganti isian itu. Nama yang
 * diketik atau diubah Pengguna dan Jenis yang dipilihnya tidak pernah ditimpa.
 */
export function isiDariSaran(
  isian: IsianTempat,
  saran: SaranTempat | null,
  saranSebelumnya: SaranTempat | null = null,
): IsianTempat {
  if (!saran) return isian;
  const nama = isian.nama.trim();
  if (nama && nama !== saranSebelumnya?.nama) return isian;
  const jenisDariSaran = !isian.jenis || isian.jenis === saranSebelumnya?.jenis;
  return { ...isian, nama: saran.nama, jenis: jenisDariSaran ? saran.jenis : isian.jenis };
}

export type KesalahanTempat = Partial<Record<keyof IsianTempat, string>>;

/** Aturan yang sama dengan server (`tempat.usulkan`), supaya pesan muncul sebelum dikirim. */
export function validasiTempat(isian: IsianTempat): KesalahanTempat {
  const salah: KesalahanTempat = {};
  if (!isian.jenis) salah.jenis = "Pilih jenis Tempat";
  const nama = isian.nama.trim();
  if (!nama) salah.nama = "Nama wajib diisi";
  else if (nama.length > 120) salah.nama = "Nama terlalu panjang";
  if (isian.patokan.trim().length > 200) salah.patokan = "Patokan terlalu panjang";
  return salah;
}

/** Contoh nama per jenis, untuk placeholder. */
export const CONTOH_NAMA: Record<JenisTempat, string> = {
  masjid: "Misal: Masjid Al-Ikhlas",
  musholla: "Misal: Musholla Nurul Huda",
  gedung: "Misal: Aula Serbaguna RW 05",
  ruang_terbuka: "Misal: Lapangan Taman Kota",
};
