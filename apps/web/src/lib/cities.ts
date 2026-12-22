import { useQuery } from "@tanstack/react-query";
import type { City } from "@workspace/db/cities";

import { distanceMeters } from "./place";

/**
 * The full kabupaten/kota list, in its own chunk so pages that don't need it never load it.
 * undefined until it has loaded (always on the server and during hydration). It is a build
 * asset, not API data: no refetching, and it does not wait for the browser to be "online".
 */
export function useCityList(enabled = true): readonly City[] | undefined {
  return useQuery({
    queryKey: ["city-list"],
    queryFn: () => import("@workspace/db/city-list").then((module) => module.CITY_LIST),
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
    networkMode: "always",
  }).data;
}

const MIN_LETTERS = 2;
const MAX_RESULTS = 40;

const words = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

const baseName = (city: City) => city.name.replace(/^(Kota|Kabupaten) /, "");

/**
 * Cities matching every typed word by the start of a word in their name or province. Order:
 * names starting with the text, then other name matches, then province matches; list order
 * within each.
 */
export function searchCities(list: readonly City[], text: string): City[] {
  const query = words(text);
  const joined = query.join("");
  if (joined.length < MIN_LETTERS) return [];
  const matchesAll = (target: string[]) =>
    query.every((part) => target.some((word) => word.startsWith(part)));

  const groups: [City[], City[], City[]] = [[], [], []];
  for (const city of list) {
    const name = words(city.name);
    // Joined, so "tanjung pinang" also finds "Tanjungpinang".
    if (words(baseName(city)).join("").startsWith(joined)) groups[0].push(city);
    else if (matchesAll(name)) groups[1].push(city);
    else if (matchesAll([...name, ...words(city.province)])) groups[2].push(city);
  }
  return groups.flat().slice(0, MAX_RESULTS);
}

/** "Surabaya"; with its type only when another area has the same name ("Kota Bogor"). */
export function shortCityName(city: City, list: readonly City[]): string {
  const base = baseName(city);
  const shared = list.some((other) => other.id !== city.id && baseName(other) === base);
  return shared ? city.name : base;
}

/** Beyond this the nearest centre says nothing: the visitor is abroad or far out at sea. */
const MAX_NEAREST_METERS = 250_000;

/** The kabupaten/kota whose centre is nearest to the point, or null far from all of them. */
export function nearestCity(
  list: readonly City[],
  point: { lat: number; lng: number },
): City | null {
  let nearest: City | null = null;
  let shortest = MAX_NEAREST_METERS;
  for (const city of list) {
    // Not a kabupaten/kota: it stands for all of DKI Jakarta, whose five kota are in the list.
    if (city.id === "jakarta") continue;
    const distance = distanceMeters(point, { lat: city.center.y, lng: city.center.x });
    if (distance > shortest) continue;
    nearest = city;
    shortest = distance;
  }
  return nearest;
}
