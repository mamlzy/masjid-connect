import type { Inputs, Outputs } from "./orpc";

export type JenisTempat = Inputs["tempat"]["usulkan"]["jenis"];
export type TempatMirip = Outputs["tempat"]["cekDuplikat"][number];

export interface IsianTempat {
  jenis: JenisTempat | null;
  nama: string;
  patokan: string;
}

export const ISIAN_TEMPAT_AWAL: IsianTempat = { jenis: null, nama: "", patokan: "" };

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
