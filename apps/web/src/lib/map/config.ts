import type { Point } from "./focus";

/**
 * The only place for the map style URL (ADR 0001). Fallback if OpenFreeMap goes away:
 * self-hosted Protomaps; just set `VITE_MAP_STYLE_URL` at build time (or change this
 * default) and adjust `color-style.ts`.
 */
export const STYLE_URL =
  import.meta.env.VITE_MAP_STYLE_URL || "https://tiles.openfreemap.org/styles/liberty";

/**
 * Photon geocoder base URL for the address results in the search box (ADR 0001). Default is
 * public Photon; the fallback is a self-hosted Photon, just set `VITE_GEOCODER_URL` at build
 * time. Set empty (`VITE_GEOCODER_URL=`), address search is off and only Places are searched.
 */
export const GEOCODER_URL: string = import.meta.env.VITE_GEOCODER_URL ?? "https://photon.komoot.io";

/** Fonts available in the OpenFreeMap glyphs. */
export const BOLD_FONT = ["Noto Sans Bold"];

/** Initial view before the Visitor's location is used: Central Jakarta. */
export const INITIAL_VIEW = { center: [106.8272, -6.1754] as [number, number], zoom: 12 };

/** Center of `INITIAL_VIEW`, e.g. for the search box before the map has loaded. */
export const INITIAL_CENTER: Point = { lng: INITIAL_VIEW.center[0], lat: INITIAL_VIEW.center[1] };

export type Theme = "light" | "dark";

/** Map palette, derived from the Hijau Daun tokens (packages/ui globals.css). */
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
