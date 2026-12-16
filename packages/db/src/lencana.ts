/**
 * Lencana dan syaratnya, urut tampil. Hanya konstanta (tanpa import) supaya web boleh
 * memakainya. `ambang` = jumlah kontribusi Terverifikasi yang dibutuhkan.
 */
export const LENCANA = [
  {
    kind: "first_step",
    nama: "Langkah Pertama",
    syarat: "1 Kajian usulanmu Terverifikasi",
    ambang: 1,
  },
  {
    kind: "pathfinder",
    nama: "Penunjuk Jalan",
    syarat: "1 Tempat baru usulanmu Terverifikasi",
    ambang: 1,
  },
  {
    kind: "watchful_eye",
    nama: "Mata Jamaah",
    syarat: "10 Konfirmasi yang sejalan dengan hasil akhir",
    ambang: 10,
  },
  {
    kind: "scribe",
    nama: "Pencatat Majelis",
    syarat: "10 Kajian usulanmu Terverifikasi",
    ambang: 10,
  },
  {
    kind: "photographer",
    nama: "Juru Foto",
    syarat: "10 Foto Jamaah yang tidak dihapus",
    ambang: 10,
  },
  {
    kind: "news_keeper",
    nama: "Penjaga Kabar",
    syarat: "5 Perubahan catatanmu Terverifikasi",
    ambang: 5,
  },
] as const;

export type JenisLencana = (typeof LENCANA)[number]["kind"];

export const JENIS_LENCANA = LENCANA.map((l) => l.kind) as [JenisLencana, ...JenisLencana[]];
