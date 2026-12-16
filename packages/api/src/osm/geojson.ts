import type { OsmFeature } from "./import.ts";

type Position = [number, number, ...number[]];

interface GeojsonFeature {
  geometry: { type: string; coordinates: unknown } | null;
  properties: Record<string, unknown> | null;
}

const RS = String.fromCodePoint(0x1e);
const TYPES = new Set<OsmFeature["type"]>(["node", "way", "relation"]);

/**
 * Satu baris `osmium export -f geojsonseq -a type,id` menjadi FiturOsm, atau null bila
 * baris itu bukan elemen OSM yang bisa dipakai. Area diambil titik tengahnya: rata-rata
 * titik sudut cincin luarnya, cukup untuk bangunan seukuran masjid.
 */
export function featureFromGeojsonLine(line: string): OsmFeature | null {
  // geojsonseq memisahkan rekaman dengan karakter RS (0x1E).
  const text = (line.startsWith(RS) ? line.slice(1) : line).trim();
  if (!text) return null;
  const feature = JSON.parse(text) as GeojsonFeature;
  const props = feature.properties ?? {};
  const type = props["@type"] as OsmFeature["type"];
  const id = Number(props["@id"]);
  const location = feature.geometry ? midPoint(feature.geometry) : null;
  if (!TYPES.has(type) || !Number.isSafeInteger(id) || !location) return null;

  const tags: Record<string, string> = {};
  for (const [key, value] of Object.entries(props)) {
    if (!key.startsWith("@") && typeof value === "string") tags[key] = value;
  }
  return { type, id, location, tags };
}

function midPoint(geometry: { type: string; coordinates: unknown }) {
  const point = cornerPoints(geometry);
  if (point.length === 0) return null;
  let lng = 0;
  let lat = 0;
  for (const [x, y] of point) {
    lng += x;
    lat += y;
  }
  return { lng: round(lng / point.length), lat: round(lat / point.length) };
}

function cornerPoints({ type, coordinates }: { type: string; coordinates: unknown }): Position[] {
  switch (type) {
    case "Point":
      return [coordinates as Position];
    case "LineString": {
      // Way tertutup juga diekspor sebagai LineString; titik tengahnya harus sama dengan areanya.
      const rule = coordinates as Position[];
      const closed =
        rule.length > 2 && rule[0]![0] === rule.at(-1)![0] && rule[0]![1] === rule.at(-1)![1];
      return closed ? withoutClosingPoint(rule) : rule;
    }
    case "Polygon":
      return withoutClosingPoint((coordinates as Position[][])[0] ?? []);
    case "MultiPolygon":
      return (coordinates as Position[][][]).flatMap((polygon) =>
        withoutClosingPoint(polygon[0] ?? []),
      );
    default:
      return [];
  }
}

/** Cincin mengulang titik pertama di akhir; jangan dihitung dua kali. */
function withoutClosingPoint(ring: Position[]): Position[] {
  return ring.length > 1 ? ring.slice(0, -1) : ring;
}

/** 7 desimal (~1 cm), presisi koordinat OSM. */
function round(n: number): number {
  return Math.round(n * 1e7) / 1e7;
}
