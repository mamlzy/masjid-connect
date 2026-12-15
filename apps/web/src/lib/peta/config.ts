import type { Titik } from "./fokus";

/**
 * Satu-satunya tempat URL style peta (ADR 0001). Cadangan bila OpenFreeMap tidak
 * tersedia: Protomaps self-host, cukup set `VITE_MAP_STYLE_URL` saat build (atau ganti
 * default ini) dan sesuaikan `warnai-style.ts`.
 */
export const STYLE_URL =
  import.meta.env.VITE_MAP_STYLE_URL || "https://tiles.openfreemap.org/styles/liberty";

/**
 * Base URL geocoder Photon untuk hasil alamat di kotak pencarian (ADR 0001). Default Photon
 * publik; cadangannya Photon self-host, cukup set `VITE_GEOCODER_URL` saat build. Bila
 * di-set kosong (`VITE_GEOCODER_URL=`), pencarian alamat mati dan hanya Tempat yang dicari.
 */
export const GEOCODER_URL: string = import.meta.env.VITE_GEOCODER_URL ?? "https://photon.komoot.io";

/** Font yang tersedia di glyph OpenFreeMap. */
export const FONT_TEBAL = ["Noto Sans Bold"];

/** Tampilan awal sebelum lokasi pengunjung dipakai: Jakarta Pusat. */
export const PANDANGAN_AWAL = { center: [106.8272, -6.1754] as [number, number], zoom: 12 };

/** Tengah `PANDANGAN_AWAL`, misal untuk kotak pencarian sebelum peta selesai dimuat. */
export const TENGAH_AWAL: Titik = { lng: PANDANGAN_AWAL.center[0], lat: PANDANGAN_AWAL.center[1] };

export type Tema = "terang" | "gelap";

/** Palet peta, diturunkan dari token Hijau Daun (packages/ui globals.css). */
export const WARNA_PETA = {
  terang: {
    primer: "#1E9E5A",
    primerTinta: "#157845",
    diAtasPrimer: "#FFFFFF",
    permukaan: "#FFFDF8",
    redup: "#6A746E",
    latar: "#F7F3EA",
    area: "#EEF0E6",
    taman: "#D6E9CF",
    hutan: "#CDE3C4",
    air: "#CFE3EE",
    airLabel: "#4F7A8C",
    gedung: "#E7E1D4",
    jalan: "#FFFFFF",
    jalanUtama: "#FFFFFF",
    jalanTepi: "#E2DACB",
    rel: "#CFC8BA",
    batas: "#B9B2A4",
    label: "#3B4540",
    labelHalo: "#F7F3EA",
  },
  gelap: {
    primer: "#3DC27A",
    primerTinta: "#66D896",
    diAtasPrimer: "#08130E",
    permukaan: "#17201C",
    redup: "#96A39C",
    latar: "#0E1512",
    area: "#1A2420",
    taman: "#1F3326",
    hutan: "#1C2E22",
    air: "#18303A",
    airLabel: "#7FA6B5",
    gedung: "#202B26",
    jalan: "#2A3631",
    jalanUtama: "#34423C",
    jalanTepi: "#1A2420",
    rel: "#3A4741",
    batas: "#4E5B55",
    label: "#C9D3CD",
    labelHalo: "#0E1512",
  },
} as const satisfies Record<Tema, Record<string, string>>;

export type WarnaPeta = (typeof WARNA_PETA)[Tema];
