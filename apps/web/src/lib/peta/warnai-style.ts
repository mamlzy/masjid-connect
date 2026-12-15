import type { TransformStyleFunction } from "maplibre-gl";

import type { WarnaPeta } from "./config.ts";

type Style = Parameters<TransformStyleFunction>[1];
type Layer = Style["layers"][number];
type Filter = NonNullable<Extract<Layer, { type: "symbol" }>["filter"]>;

const POI = new Set(["poi_r1", "poi_r7", "poi_r20", "poi_transit"]);

/**
 * Mewarnai ulang style OpenFreeMap Liberty ke palet Hijau Daun: latar krem (atau
 * gelap), hijau lembut untuk taman, jalan netral, dan POI bawaan diredupkan.
 * Ikon masjid bawaan disembunyikan karena Tempat digambar sebagai layer sendiri.
 * Dipakai sebagai `transformStyle`, jadi tidak ada kedipan warna asli.
 */
export function warnaiStyle(style: Style, w: WarnaPeta): Style {
  return { ...style, layers: style.layers.map((layer) => warnaiLayer(layer, w)) };
}

function warnaiLayer(layer: Layer, w: WarnaPeta): Layer {
  const id = layer.id;
  switch (layer.type) {
    case "background":
      return { ...layer, paint: { ...layer.paint, "background-color": w.latar } };
    case "raster":
      // Relief Natural Earth di zoom rendah: tipis saja supaya tidak kotor.
      return {
        ...layer,
        paint: { ...layer.paint, "raster-opacity": 0.08, "raster-saturation": -1 },
      };
    case "fill":
      return { ...layer, paint: { ...layer.paint, "fill-color": warnaIsian(id, w) } };
    case "fill-extrusion":
      return { ...layer, paint: { ...layer.paint, "fill-extrusion-color": w.gedung } };
    case "line":
      return { ...layer, paint: { ...layer.paint, "line-color": warnaGaris(id, w) } };
    case "symbol": {
      const paint = {
        ...layer.paint,
        "text-color": id.startsWith("water") ? w.airLabel : w.label,
        "text-halo-color": w.labelHalo,
      };
      if (!POI.has(id)) return { ...layer, paint };
      return {
        ...layer,
        filter: [
          "all",
          layer.filter ?? true,
          ["!=", ["get", "class"], "place_of_worship"],
        ] as Filter,
        paint: { ...paint, "icon-opacity": 0.35, "text-opacity": 0.5, "text-color": w.redup },
      };
    }
    default:
      return layer;
  }
}

function warnaIsian(id: string, w: WarnaPeta): string {
  if (id === "water") return w.air;
  if (id.startsWith("building")) return w.gedung;
  if (id === "park" || id === "landcover_grass" || id.startsWith("landuse_pitch")) return w.taman;
  if (id === "landcover_wood" || id === "landuse_cemetery" || id === "landcover_wetland") {
    return w.hutan;
  }
  if (id === "road_area_pattern") return w.jalan;
  return w.area;
}

function warnaGaris(id: string, w: WarnaPeta): string {
  if (id.startsWith("waterway")) return w.air;
  if (id.startsWith("boundary")) return w.batas;
  if (id === "park_outline") return w.taman;
  if (id.includes("rail")) return w.rel;
  if (id.includes("casing")) return w.jalanTepi;
  if (/motorway|trunk|primary|secondary|tertiary|link/.test(id)) return w.jalanUtama;
  return w.jalan;
}
