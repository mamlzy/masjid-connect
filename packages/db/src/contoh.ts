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
  osmTipe: "way",
  osmId: 25_434_484,
} as const;
