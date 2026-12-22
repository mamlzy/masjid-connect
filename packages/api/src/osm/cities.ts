/** Builds the kabupaten/kota list (`packages/db/src/city-list.ts`) from OSM data. Pure. */
import { CITY_SHORTCUTS, type City } from "@workspace/db/cities";

/** x = longitude, y = latitude. */
export interface Point {
  x: number;
  y: number;
}

type Ring = [number, number][];

/** An OSM boundary relation: a province (level 4) or a kabupaten/kota (level 5). */
export interface AdminArea {
  id: number;
  level: 4 | 5;
  tags: Record<string, string>;
  /** GeoJSON multipolygon: per polygon the outer ring, then its holes. Empty: border cut off. */
  polygons: Ring[][];
  /** The relation's `admin_centre` member, if it has one. */
  centre: Point | null;
}

/** Any other tagged OSM object: a town (`place=*`), an office, or something of no use here. */
export interface Spot {
  tags: Record<string, string>;
  location: Point;
}

/**
 * Capitals that OSM marks wrongly or not at all, by the name OSM gives them there. Only the name
 * comes from here; the position is OSM's. Checked against the "Ibu kota" column of
 * https://id.wikipedia.org/wiki/Daftar_kabupaten_di_Indonesia (Kepmendagri 100.1.1-6117/2022).
 */
export const CAPITALS: Readonly<Record<string, string>> = {
  "Kabupaten Aceh Besar": "Jantho",
  // The capital, Mangupura, is several kelurahan. The government centre is in this one.
  "Kabupaten Badung": "Sempidi",
  "Kabupaten Bintan": "Bandar Seri Bentan",
  "Kabupaten Blitar": "Kanigoro",
  "Kabupaten Kepulauan Sangihe": "Tahuna",
  "Kabupaten Kepulauan Seribu": "Pulau Pramuka",
  "Kabupaten Kepulauan Siau Tagulandang Biaro": "Ondong Siau",
  "Kabupaten Kepulauan Talaud": "Melonguane",
  "Kabupaten Lampung Timur": "Sukadana",
  "Kabupaten Maluku Tenggara": "Langgur",
  "Kabupaten Maybrat": "Kumurkek",
  "Kabupaten Ogan Ilir": "Indralaya",
  "Kabupaten Parigi Moutong": "Parigi",
  // OSM has no place for the capital, Gedong Tataan, only the government office there.
  "Kabupaten Pesawaran": "Pemerintah Kabupaten Pesawaran",
  "Kabupaten Sabu Raijua": "Menia",
  "Kabupaten Serang": "Ciruas",
  "Kabupaten Sorong": "Aimas",
  "Kabupaten Tegal": "Slawi",
  "Kabupaten Teluk Wondama": "Rasiei",
};

/**
 * Where a centre came from, best first: the capital named in \`CAPITALS\`, the relation's own `admin_centre`, a place tagged as
 * the seat of a kabupaten/kota, the regent's or mayor's office, the main town, or just a
 * point inside the area.
 */
export type CentreSource = "capital" | "admin_centre" | "seat" | "office" | "town" | "inside";

export interface BuiltCities {
  /** By name without its type, kota before kabupaten. */
  cities: City[];
  /** By name; not for the shortcuts, which keep their own centre. */
  centreSources: Record<string, CentreSource>;
  /** Entries of \`CAPITALS\` that OSM does not have in their area, as "area: capital". */
  missingCapitals: string[];
  /** Areas in Indonesia that are not in `cities`, and why. */
  problems: string[];
}

export function buildCities(areas: AdminArea[], spots: Spot[]): BuiltCities {
  const provinces = areas.filter(
    (area) => area.level === 4 && area.tags["ISO3166-2"]?.startsWith("ID-"),
  );
  const found = new Map<string, City & { base: string }>();
  const jakarta = provinces.find((area) => area.tags["ISO3166-2"] === "ID-JK");
  if (jakarta) {
    const { id, name, center } = CITY_SHORTCUTS.find((city) => city.id === "jakarta")!;
    found.set(name, { base: name, id, name, province: provinceName(jakarta), center });
  }
  const centreSources: BuiltCities["centreSources"] = {};
  const missingCapitals: string[] = [];
  const problems: string[] = [];
  const seats = spots.filter(isSeat);
  const offices = spots.filter(
    ({ tags }) => OFFICE.Kota.test(tags.name ?? "") || OFFICE.Kabupaten.test(tags.name ?? ""),
  );
  const towns = spots.filter(({ tags }) => tags.place === "city" || tags.place === "town");

  for (const area of areas) {
    if (area.level !== 5) continue;
    const inside = pointInside(area.polygons);
    const taggedType = areaType(area.tags);
    const province =
      (inside && provinces.find((option) => contains(option.polygons, inside))) ??
      // Foreign areas next to the border have no Indonesian type (but Malaysia has a Kota Tinggi).
      (taggedType && nearestCutOff(provinces, area.centre ?? inside));
    if (!province) continue;
    const type = taggedType ?? (/^kota /i.test(area.tags.name ?? "") ? "Kota" : null);

    const base = baseName(area.tags.name ?? "");
    if (!type || !base) {
      problems.push(`r${area.id} ${area.tags.name}: neither kota nor kabupaten`);
      continue;
    }
    const name = `${type} ${base}`;
    if (found.has(name)) {
      problems.push(`r${area.id} ${name}: same name as an earlier area`);
      continue;
    }
    const within = (options: Spot[]) =>
      options.filter((option) => contains(area.polygons, option.location));
    const capital = CAPITALS[name];
    const capitalPoint = capital && capitalNamed(capital, within(spots));
    if (capital && !capitalPoint) missingCapitals.push(`${name}: ${capital}`);
    const candidates: [CentreSource, Point | null | undefined][] = [
      ["capital", capitalPoint || null],
      ["admin_centre", area.centre],
      ["seat", biggest(within(seats), base)],
      ["office", within(offices).find(({ tags }) => OFFICE[type].test(tags.name!))?.location],
      ["town", biggest(within(towns), base)],
      ["inside", inside],
    ];
    const [source, center] = candidates.find(([, point]) => point) ?? [];
    if (!source || !center) {
      problems.push(`r${area.id} ${name}: no border and no centre`);
      continue;
    }
    const shortcut = CITY_SHORTCUTS.find((city) => `Kota ${city.name}` === name);
    if (!shortcut) centreSources[name] = source;
    found.set(name, {
      base,
      id: shortcut?.id ?? slug(name),
      name,
      province: provinceName(province),
      center: shortcut?.center ?? rounded(center),
    });
  }

  const cities = [...found.values()]
    .toSorted((a, b) => compare(a.base, b.base) || compare(b.name, a.name))
    .map(({ id, name, province, center }) => ({ id, name, province, center }));
  return { cities, centreSources, missingCapitals, problems };
}

/** The everyday names, shorter than OSM's ("Daerah Khusus Ibukota Jakarta"). */
const PROVINCE_NAMES: Record<string, string> = {
  "ID-JK": "DKI Jakarta",
  "ID-YO": "DI Yogyakarta",
};

const provinceName = ({ tags }: AdminArea) => PROVINCE_NAMES[tags["ISO3166-2"]!] ?? tags.name!;

/**
 * Extracts are cut at the national border, which leaves a province there without a complete
 * border of its own. Its areas are the ones that are in no other province.
 */
function nearestCutOff(provinces: AdminArea[], point: Point | null): AdminArea | undefined {
  if (!point) return undefined;
  const distance = ({ centre }: AdminArea) => Math.hypot(centre!.x - point.x, centre!.y - point.y);
  return provinces
    .filter((option) => option.polygons.length === 0 && option.centre)
    .toSorted((a, b) => distance(a) - distance(b))[0];
}

const baseName = (name: string) =>
  name
    .replace(/^(Kota|Kabupaten|Kab\.?)( Administrasi)? /i, "")
    .replace(/ Regency$/, "")
    .trim();

/**
 * From the Kemendagri code ("11.74": 71 and up is a kota), else from the tags that spell the
 * type out.
 */
function areaType(tags: AdminArea["tags"]): "Kota" | "Kabupaten" | null {
  const code = /^\d\d\.(\d\d)$/.exec(tags["ref:ID:kemendagri"] ?? tags["ref:kemendagri"] ?? "");
  if (code) return Number(code[1]) >= 71 ? "Kota" : "Kabupaten";
  const wikipedia = tags.wikipedia ?? "";
  for (const text of [tags.official_name, tags["border_type:id"], wikipedia.replace(/^id:/, "")]) {
    if (/^kota\b/i.test(text ?? "")) return "Kota";
    if (/^kabupaten\b/i.test(text ?? "")) return "Kabupaten";
  }
  return wikipedia.endsWith(" Regency") || /^kabupaten\b/i.test(tags.name ?? "")
    ? "Kabupaten"
    : null;
}

/** Tagged as the seat of a kabupaten/kota (5) or of something above it. */
function isSeat({ tags }: Spot): boolean {
  if (!tags.place || tags.place === "region") return false;
  return ["yes", "4", "5"].includes(tags.capital ?? "") || tags.admin_level === "5";
}

/** Names of the main office, not of a residence ("Rumah Dinas Bupati") or a deputy's office. */
const OFFICE = {
  Kota: /^((kantor|gedung) wali ?kota|balai ?kota)\b/i,
  Kabupaten: /^(kantor|gedung) bupati\b/i,
};

const PLACE_SIZES = ["city", "town", "village", "suburb", "hamlet"];

/** The biggest kind of place with that name, else a government office with it. */
function capitalNamed(name: string, spots: Spot[]): Point | undefined {
  const size = ({ tags }: Spot) => {
    const index = PLACE_SIZES.indexOf(tags.place ?? "");
    if (index >= 0) return index;
    return tags.office === "government" ? PLACE_SIZES.length : Infinity;
  };
  return spots
    .filter((spot) => spot.tags.name === name && size(spot) !== Infinity)
    .toSorted((a, b) => size(a) - size(b))[0]?.location;
}

/** The town named like the area, else a city before a town, else the one with most people. */
function biggest(towns: Spot[], base: string): Point | undefined {
  const rank = ({ tags }: Spot) => (tags.name === base ? 2 : tags.place === "city" ? 1 : 0);
  const population = ({ tags }: Spot) => Number(tags.population) || 0;
  return towns.toSorted((a, b) => rank(b) - rank(a) || population(b) - population(a))[0]?.location;
}

/** Even-odd rule over every ring, so holes count as outside. */
function contains(polygons: Ring[][], point: Point): boolean {
  const box = boxOf(polygons);
  if (point.x < box.west || point.x > box.east || point.y < box.south || point.y > box.north) {
    return false;
  }
  let inside = false;
  for (const ring of polygons.flat()) {
    for (const x of crossings(ring, point.y)) if (x > point.x) inside = !inside;
  }
  return inside;
}

interface Box {
  west: number;
  south: number;
  east: number;
  north: number;
}

const boxes = new WeakMap<Ring[][], Box>();

/** Remembered per area: borders have up to 100,000 points and are tested against every town. */
function boxOf(polygons: Ring[][]): Box {
  const known = boxes.get(polygons);
  if (known) return known;
  const box: Box = { west: Infinity, south: Infinity, east: -Infinity, north: -Infinity };
  for (const [outer] of polygons) {
    for (const [x, y] of outer ?? []) {
      box.west = Math.min(box.west, x);
      box.east = Math.max(box.east, x);
      box.south = Math.min(box.south, y);
      box.north = Math.max(box.north, y);
    }
  }
  boxes.set(polygons, box);
  return box;
}

/** Longitudes where the ring crosses that latitude. */
function crossings(ring: Ring, y: number): number[] {
  const result: number[] = [];
  for (let i = 1; i < ring.length; i++) {
    const [x1, y1] = ring[i - 1]!;
    const [x2, y2] = ring[i]!;
    if (y1 > y !== y2 > y) result.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
  }
  return result;
}

/** Middle of the widest stretch of the biggest polygon at its middle latitude. */
function pointInside(polygons: Ring[][]): Point | null {
  let largest: { rings: Ring[]; box: Box; size: number } | null = null;
  for (const rings of polygons) {
    const box = boxOf([rings]);
    const size = (box.east - box.west) * (box.north - box.south);
    if (!largest || size > largest.size) largest = { rings, box, size };
  }
  if (!largest) return null;

  const y = (largest.box.south + largest.box.north) / 2;
  const xs = largest.rings.flatMap((ring) => crossings(ring, y)).toSorted((a, b) => a - b);
  let widest: Point | null = null;
  let width = 0;
  for (let i = 1; i < xs.length; i += 2) {
    const stretch = xs[i]! - xs[i - 1]!;
    if (stretch <= width) continue;
    width = stretch;
    widest = { x: xs[i - 1]! + stretch / 2, y };
  }
  return widest;
}

/** 4 decimals (~11 m) is plenty for a town centre. */
const rounded = ({ x, y }: Point): Point => ({ x: Number(x.toFixed(4)), y: Number(y.toFixed(4)) });

const slug = (name: string) =>
  name
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-|-$/g, "");

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
