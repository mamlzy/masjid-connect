/**
 * Data contoh yang ditanam oleh `pnpm db:setup`. Modul ini sengaja hanya berisi
 * konstanta (hanya import tipe) supaya web boleh memakainya tanpa ikut mem-bundle Drizzle.
 */
import type { Pola, WaktuKajian } from "@workspace/jadwal";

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
  referensiCommons: "Category:Istiqlal Mosque",
} as const;

/**
 * Foto Arsip contoh untuk Masjid Istiqlal (berkas Commons sungguhan), agar tab Foto Arsip
 * terisi tanpa menjalankan `pnpm foto:arsip`.
 */
export const FOTO_ARSIP_CONTOH = [
  {
    berkas: "Ablution fountain Istiqlal Mosque Jakarta.jpg",
    halaman:
      "https://commons.wikimedia.org/wiki/File:Ablution_fountain_Istiqlal_Mosque_Jakarta.jpg",
    pembuat: "Aisha Tanduk",
    lisensi: "CC BY-SA 4.0",
    lisensiUrl: "https://creativecommons.org/licenses/by-sa/4.0",
    lebar: 3072,
    tinggi: 4080,
  },
] as const;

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

/** Fasilitas contoh untuk Masjid Istiqlal. */
export const FASILITAS_CONTOH = [
  "parkir_motor",
  "parkir_mobil",
  "area_akhwat",
  "ac",
  "tempat_wudhu",
] as const;

/** Pemateri contoh (fiktif), pria dan wanita, agar placeholder avatar keduanya terlihat. */
export const PEMATERI_CONTOH = [
  {
    id: "5a0e2b7c-1d3f-4a6b-9c8d-000000000001",
    nama: "Ahmad Fauzan",
    gelar: "Ustadz",
    gender: "pria",
    status: "terverifikasi",
    alias: ["UAF", "Ustadz Fauzan"],
    link: ["https://www.youtube.com/@contoh-ahmad-fauzan"],
  },
  {
    id: "5a0e2b7c-1d3f-4a6b-9c8d-000000000002",
    nama: "Nurul Aini",
    gelar: "Ustadzah",
    gender: "wanita",
    status: "terverifikasi",
  },
  {
    id: "5a0e2b7c-1d3f-4a6b-9c8d-000000000003",
    nama: "Rizal Maulana",
    gelar: "Ustadz",
    gender: "pria",
    status: "usulan",
  },
  {
    id: "5a0e2b7c-1d3f-4a6b-9c8d-000000000004",
    nama: "Dimas Pratama",
    gelar: "Ustadz",
    gender: "pria",
    status: "terverifikasi",
  },
  {
    id: "5a0e2b7c-1d3f-4a6b-9c8d-000000000005",
    nama: "Salma Huda",
    gelar: "Ustadzah",
    gender: "wanita",
    status: "terverifikasi",
  },
] as const;

const [FAUZAN, NURUL, RIZAL, DIMAS, SALMA] = PEMATERI_CONTOH.map((p) => p.id) as [
  string,
  string,
  string,
  string,
  string,
];

type KajianContoh = {
  id: string;
  tempatId: string;
  jenis: "rutin" | "sekali";
  pola: Pola;
  waktu: WaktuKajian;
  judul: string;
  tema: string | null;
  audiens: "umum" | "muslimah" | "ikhwan";
  linkLive: string | null;
  catatan: string | null;
  status: "usulan" | "terverifikasi";
  /** Id Pemateri tetap, urut. */
  pemateri: string[];
};

/** Kajian contoh (fiktif). */
export const KAJIAN_CONTOH: KajianContoh[] = [
  {
    id: "7c3d9e1f-2a4b-4c5d-8e6f-000000000001",
    tempatId: TEMPAT_CONTOH.id,
    jenis: "rutin",
    pola: { jenis: "mingguan", hari: ["senin", "rabu", "jumat"] },
    waktu: { jenis: "bada", sholat: "maghrib" },
    judul: "Tafsir Juz 'Amma",
    tema: "Tafsir Ibnu Katsir",
    audiens: "umum",
    linkLive: "https://www.youtube.com/@contoh",
    catatan: null,
    status: "terverifikasi",
    pemateri: [FAUZAN],
  },
  {
    id: "7c3d9e1f-2a4b-4c5d-8e6f-000000000002",
    tempatId: TEMPAT_CONTOH.id,
    jenis: "rutin",
    pola: { jenis: "mingguan", hari: ["selasa", "kamis"] },
    waktu: { jenis: "jam", jam: "09:30" },
    judul: "Fiqih Muslimah: Thaharah",
    tema: "Matan Abu Syuja'",
    audiens: "muslimah",
    linkLive: null,
    catatan: "Di ruang serbaguna lantai 2",
    status: "terverifikasi",
    pemateri: [NURUL, SALMA],
  },
  {
    id: "7c3d9e1f-2a4b-4c5d-8e6f-000000000003",
    tempatId: TEMPAT_CONTOH.id,
    jenis: "rutin",
    pola: { jenis: "mingguan", hari: ["selasa", "sabtu"] },
    waktu: { jenis: "bada", sholat: "ashar" },
    judul: "Tadabbur Surat Al-Kahfi",
    tema: null,
    audiens: "umum",
    linkLive: null,
    catatan: null,
    status: "usulan",
    pemateri: [RIZAL],
  },
  {
    id: "7c3d9e1f-2a4b-4c5d-8e6f-000000000004",
    tempatId: TEMPAT_CONTOH.id,
    jenis: "rutin",
    pola: { jenis: "bulanan", hari: "ahad", pekanKe: [1, 3] },
    waktu: { jenis: "bada", sholat: "subuh" },
    judul: "Kajian Kitab Riyadhus Shalihin",
    tema: "Riyadhus Shalihin",
    audiens: "umum",
    linkLive: null,
    catatan: null,
    status: "terverifikasi",
    pemateri: [DIMAS],
  },
  {
    id: "7c3d9e1f-2a4b-4c5d-8e6f-000000000005",
    tempatId: TEMPAT_CONTOH_PETA[0].id,
    jenis: "rutin",
    pola: { jenis: "mingguan", hari: ["kamis"] },
    waktu: { jenis: "jam", jam: "19:30" },
    judul: "Sirah Nabawiyah untuk Pemuda",
    tema: null,
    audiens: "umum",
    linkLive: null,
    catatan: null,
    status: "terverifikasi",
    pemateri: [DIMAS],
  },
];
