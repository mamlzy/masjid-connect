/**
 * Cities to choose from for visitors who deny location permission. Constants only (no
 * imports) so web can use them. `center` = city centre point (x = longitude, y = latitude).
 */
export const CITIES = [
  { id: "jakarta", name: "Jakarta", center: { x: 106.8272, y: -6.1754 } },
  { id: "bogor", name: "Bogor", center: { x: 106.7972, y: -6.5971 } },
  { id: "depok", name: "Depok", center: { x: 106.8186, y: -6.4025 } },
  { id: "tangerang", name: "Tangerang", center: { x: 106.6403, y: -6.1783 } },
  { id: "bekasi", name: "Bekasi", center: { x: 106.9896, y: -6.2383 } },
  { id: "bandung", name: "Bandung", center: { x: 107.6191, y: -6.9175 } },
] as const;

export type CityId = (typeof CITIES)[number]["id"];

export const CITY_IDS = CITIES.map((city) => city.id) as [CityId, ...CityId[]];

export const THEMES = ["system", "light", "dark"] as const;

export type Theme = (typeof THEMES)[number];
