/**
 * Lencana dan syaratnya, urut tampil. Hanya konstanta (tanpa import) supaya web boleh
 * memakainya. `ambang` = jumlah kontribusi Terverifikasi yang dibutuhkan.
 */
export const LENCANA = [
  {
    jenis: "langkah_pertama",
    nama: "Langkah Pertama",
    syarat: "1 Kajian usulanmu Terverifikasi",
    ambang: 1,
  },
  {
    jenis: "penunjuk_jalan",
    nama: "Penunjuk Jalan",
    syarat: "1 Tempat baru usulanmu Terverifikasi",
    ambang: 1,
  },
  {
    jenis: "mata_jamaah",
    nama: "Mata Jamaah",
    syarat: "10 Konfirmasi yang sejalan dengan hasil akhir",
    ambang: 10,
  },
  {
    jenis: "pencatat_majelis",
    nama: "Pencatat Majelis",
    syarat: "10 Kajian usulanmu Terverifikasi",
    ambang: 10,
  },
  {
    jenis: "juru_foto",
    nama: "Juru Foto",
    syarat: "10 Foto Jamaah yang tidak dihapus",
    ambang: 10,
  },
  {
    jenis: "penjaga_kabar",
    nama: "Penjaga Kabar",
    syarat: "5 Perubahan catatanmu Terverifikasi",
    ambang: 5,
  },
] as const;

export type JenisLencana = (typeof LENCANA)[number]["jenis"];

export const JENIS_LENCANA = LENCANA.map((l) => l.jenis) as [JenisLencana, ...JenisLencana[]];
