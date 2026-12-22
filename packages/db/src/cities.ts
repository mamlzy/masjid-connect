/** Constants and types only (no imports), so web can use them without loading `city-list.ts`. */

/** A kabupaten/kota to choose as a location (or "Jakarta", all of DKI Jakarta). */
export interface City {
  /** Stable: stored in `users.city` and in browsers. */
  id: string;
  /** With its type, so same-named areas differ: "Kota Bogor", "Kabupaten Bogor". */
  name: string;
  province: string;
  /** Administrative centre or main town (x = longitude, y = latitude). */
  center: { x: number; y: number };
}

/**
 * The cities offered as one-tap shortcuts. They are also in `CITY_LIST`, with the same id and
 * centre and a longer name. Everything else in that list is found by searching.
 */
export const CITY_SHORTCUTS = [
  { id: "jakarta", name: "Jakarta", center: { x: 106.8272, y: -6.1754 } },
  { id: "bogor", name: "Bogor", center: { x: 106.7972, y: -6.5971 } },
  { id: "depok", name: "Depok", center: { x: 106.8186, y: -6.4025 } },
  { id: "tangerang", name: "Tangerang", center: { x: 106.6403, y: -6.1783 } },
  { id: "bekasi", name: "Bekasi", center: { x: 106.9896, y: -6.2383 } },
  { id: "bandung", name: "Bandung", center: { x: 107.6191, y: -6.9175 } },
] as const satisfies Omit<City, "province">[];

export const THEMES = ["system", "light", "dark"] as const;

export type Theme = (typeof THEMES)[number];
