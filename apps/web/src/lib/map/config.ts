import type { Point } from "./focus";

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
export const BOLD_FONT = ["Noto Sans Bold"];

/** Tampilan awal sebelum lokasi pengunjung dipakai: Jakarta Pusat. */
export const INITIAL_VIEW = { center: [106.8272, -6.1754] as [number, number], zoom: 12 };

/** Tengah `PANDANGAN_AWAL`, misal untuk kotak pencarian sebelum peta selesai dimuat. */
export const INITIAL_CENTER: Point = { lng: INITIAL_VIEW.center[0], lat: INITIAL_VIEW.center[1] };

export type Theme = "light" | "dark";

/** Palet peta, diturunkan dari token Hijau Daun (packages/ui globals.css). */
export const MAP_COLORS = {
  light: {
    primary: "#1E9E5A",
    primaryInk: "#157845",
    onPrimary: "#FFFFFF",
    surface: "#FFFDF8",
    muted: "#6A746E",
    background: "#F7F3EA",
    area: "#EEF0E6",
    park: "#D6E9CF",
    forest: "#CDE3C4",
    water: "#CFE3EE",
    waterLabel: "#4F7A8C",
    building: "#E7E1D4",
    road: "#FFFFFF",
    majorRoad: "#FFFFFF",
    roadCasing: "#E2DACB",
    rail: "#CFC8BA",
    boundary: "#B9B2A4",
    label: "#3B4540",
    labelHalo: "#F7F3EA",
  },
  dark: {
    primary: "#3DC27A",
    primaryInk: "#66D896",
    onPrimary: "#08130E",
    surface: "#17201C",
    muted: "#96A39C",
    background: "#0E1512",
    area: "#1A2420",
    park: "#1F3326",
    forest: "#1C2E22",
    water: "#18303A",
    waterLabel: "#7FA6B5",
    building: "#202B26",
    road: "#2A3631",
    majorRoad: "#34423C",
    roadCasing: "#1A2420",
    rail: "#3A4741",
    boundary: "#4E5B55",
    label: "#C9D3CD",
    labelHalo: "#0E1512",
  },
} as const satisfies Record<Theme, Record<string, string>>;

export type MapColors = (typeof MAP_COLORS)[Theme];
