import type { FiturOsm } from "./impor.ts";

type Posisi = [number, number, ...number[]];

interface FiturGeojson {
  geometry: { type: string; coordinates: unknown } | null;
  properties: Record<string, unknown> | null;
}

const RS = String.fromCodePoint(0x1e);
const TIPE = new Set<FiturOsm["tipe"]>(["node", "way", "relation"]);

/**
 * Satu baris `osmium export -f geojsonseq -a type,id` menjadi FiturOsm, atau null bila
 * baris itu bukan elemen OSM yang bisa dipakai. Area diambil titik tengahnya: rata-rata
 * titik sudut cincin luarnya, cukup untuk bangunan seukuran masjid.
 */
export function fiturDariBarisGeojson(baris: string): FiturOsm | null {
  // geojsonseq memisahkan rekaman dengan karakter RS (0x1E).
  const teks = (baris.startsWith(RS) ? baris.slice(1) : baris).trim();
  if (!teks) return null;
  const fitur = JSON.parse(teks) as FiturGeojson;
  const props = fitur.properties ?? {};
  const tipe = props["@type"] as FiturOsm["tipe"];
  const id = Number(props["@id"]);
  const lokasi = fitur.geometry ? titikTengah(fitur.geometry) : null;
  if (!TIPE.has(tipe) || !Number.isSafeInteger(id) || !lokasi) return null;

  const tags: Record<string, string> = {};
  for (const [kunci, nilai] of Object.entries(props)) {
    if (!kunci.startsWith("@") && typeof nilai === "string") tags[kunci] = nilai;
  }
  return { tipe, id, lokasi, tags };
}

function titikTengah(geometry: { type: string; coordinates: unknown }) {
  const titik = titikSudut(geometry);
  if (titik.length === 0) return null;
  let lng = 0;
  let lat = 0;
  for (const [x, y] of titik) {
    lng += x;
    lat += y;
  }
  return { lng: bulatkan(lng / titik.length), lat: bulatkan(lat / titik.length) };
}

function titikSudut({ type, coordinates }: { type: string; coordinates: unknown }): Posisi[] {
  switch (type) {
    case "Point":
      return [coordinates as Posisi];
    case "LineString": {
      // Way tertutup juga diekspor sebagai LineString; titik tengahnya harus sama dengan areanya.
      const garis = coordinates as Posisi[];
      const tertutup =
        garis.length > 2 && garis[0]![0] === garis.at(-1)![0] && garis[0]![1] === garis.at(-1)![1];
      return tertutup ? tanpaTitikPenutup(garis) : garis;
    }
    case "Polygon":
      return tanpaTitikPenutup((coordinates as Posisi[][])[0] ?? []);
    case "MultiPolygon":
      return (coordinates as Posisi[][][]).flatMap((poligon) =>
        tanpaTitikPenutup(poligon[0] ?? []),
      );
    default:
      return [];
  }
}

/** Cincin mengulang titik pertama di akhir; jangan dihitung dua kali. */
function tanpaTitikPenutup(cincin: Posisi[]): Posisi[] {
  return cincin.length > 1 ? cincin.slice(0, -1) : cincin;
}

/** 7 desimal (~1 cm), presisi koordinat OSM. */
function bulatkan(n: number): number {
  return Math.round(n * 1e7) / 1e7;
}
