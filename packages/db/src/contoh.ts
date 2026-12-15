/**
 * Data contoh yang ditanam oleh `pnpm db:setup`. Modul ini sengaja hanya berisi
 * konstanta (tanpa import) supaya web boleh memakainya tanpa ikut mem-bundle Drizzle.
 */
export const TEMPAT_CONTOH = {
  id: "6f1c2a8e-3b4d-4e5f-9a1b-2c3d4e5f6a7b",
  jenis: "masjid",
  nama: "Masjid Istiqlal",
  alamat: "Jl. Taman Wijaya Kusuma, Pasar Baru, Sawah Besar, Jakarta Pusat",
  lokasi: { x: 106.8313, y: -6.1702 },
  zonaWaktu: "WIB",
  status: "terverifikasi",
  osmTipe: "relation",
  osmId: 9_627_236,
} as const;

/** Tempat contoh tambahan agar Peta punya pin, cluster, dan Usulan saat pengembangan. */
export const TEMPAT_CONTOH_PETA = [
  {
    id: "0b8f4c1e-6a2d-4f7b-8c3e-1d2a3b4c5d01",
    jenis: "masjid",
    nama: "Masjid Cut Meutia",
    alamat: "Jl. Taman Cut Mutiah No.1, Menteng, Jakarta Pusat",
    lokasi: { x: 106.8317, y: -6.1868 },
    zonaWaktu: "WIB",
    status: "terverifikasi",
  },
  {
    id: "0b8f4c1e-6a2d-4f7b-8c3e-1d2a3b4c5d02",
    jenis: "masjid",
    nama: "Masjid Sunda Kelapa",
    alamat: "Jl. Taman Sunda Kelapa No.16, Menteng, Jakarta Pusat",
    lokasi: { x: 106.8325, y: -6.2008 },
    zonaWaktu: "WIB",
    status: "terverifikasi",
  },
  {
    id: "0b8f4c1e-6a2d-4f7b-8c3e-1d2a3b4c5d03",
    jenis: "gedung",
    nama: "Aula Kajian Gondangdia",
    alamat: "Dekat Stasiun Gondangdia",
    lokasi: { x: 106.8323, y: -6.1859 },
    zonaWaktu: "WIB",
    status: "usulan",
  },
  {
    id: "0b8f4c1e-6a2d-4f7b-8c3e-1d2a3b4c5d04",
    jenis: "musholla",
    nama: "Musholla Al-Ikhlas Pasar Baru",
    alamat: null,
    lokasi: { x: 106.8345, y: -6.1665 },
    zonaWaktu: "WIB",
    status: "usulan",
  },
  {
    id: "0b8f4c1e-6a2d-4f7b-8c3e-1d2a3b4c5d05",
    jenis: "masjid",
    nama: "Masjid Agung Al-Azhar",
    alamat: "Jl. Sisingamangaraja, Kebayoran Baru, Jakarta Selatan",
    lokasi: { x: 106.7993, y: -6.2353 },
    zonaWaktu: "WIB",
    status: "terverifikasi",
  },
  {
    id: "0b8f4c1e-6a2d-4f7b-8c3e-1d2a3b4c5d06",
    jenis: "ruang_terbuka",
    nama: "Lapangan Masjid Diponegoro TMII",
    alamat: "Taman Mini Indonesia Indah, Jakarta Timur",
    lokasi: { x: 106.8951, y: -6.3024 },
    zonaWaktu: "WIB",
    status: "usulan",
  },
] as const;
