import type { City } from "@workspace/db/cities";
import { CITY_LIST } from "@workspace/db/city-list";
import { z } from "zod";

const CITIES_BY_ID: ReadonlyMap<string, City> = new Map(CITY_LIST.map((city) => [city.id, city]));

/** The city with that id, or undefined when the list does not have it. */
export function findCity(id: string): City | undefined {
  return CITIES_BY_ID.get(id);
}

/** Input: only ids from `CITY_LIST`. A plain string in the types, not a union of 500 ids. */
export const CityIdSchema = z
  .string()
  .refine((id) => CITIES_BY_ID.has(id), { error: "Kota tidak dikenal" });
