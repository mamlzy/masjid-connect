import type { TransformStyleFunction } from "maplibre-gl";

import type { MapColors } from "./config.ts";

type Style = Parameters<TransformStyleFunction>[1];
type Layer = Style["layers"][number];
type Filter = NonNullable<Extract<Layer, { type: "symbol" }>["filter"]>;

const POI = new Set(["poi_r1", "poi_r7", "poi_r20", "poi_transit"]);

/**
 * Recolors the OpenFreeMap Liberty style to the Hijau Daun palette: cream (or dark)
 * background, soft green for parks, neutral roads, and dimmed built-in POIs.
 * The built-in mosque icons are hidden because Places are drawn as their own layer.
 * Used as `transformStyle`, so the original colors never flash.
 */
export function colorStyle(style: Style, w: MapColors): Style {
  return { ...style, layers: style.layers.map((layer) => colorLayer(layer, w)) };
}

function colorLayer(layer: Layer, w: MapColors): Layer {
  const id = layer.id;
  switch (layer.type) {
    case "background":
      return { ...layer, paint: { ...layer.paint, "background-color": w.background } };
    case "raster":
      // Natural Earth relief at low zoom: keep it faint so it doesn't look dirty.
      return {
        ...layer,
        paint: { ...layer.paint, "raster-opacity": 0.08, "raster-saturation": -1 },
      };
    case "fill":
      return { ...layer, paint: { ...layer.paint, "fill-color": fillColor(id, w) } };
    case "fill-extrusion":
      return { ...layer, paint: { ...layer.paint, "fill-extrusion-color": w.building } };
    case "line":
      return { ...layer, paint: { ...layer.paint, "line-color": lineColor(id, w) } };
    case "symbol": {
      const paint = {
        ...layer.paint,
        "text-color": id.startsWith("water") ? w.waterLabel : w.label,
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
        paint: { ...paint, "icon-opacity": 0.35, "text-opacity": 0.5, "text-color": w.muted },
      };
    }
    default:
      return layer;
  }
}

function fillColor(id: string, w: MapColors): string {
  if (id === "water") return w.water;
  if (id.startsWith("building")) return w.building;
  if (id === "park" || id === "landcover_grass" || id.startsWith("landuse_pitch")) return w.park;
  if (id === "landcover_wood" || id === "landuse_cemetery" || id === "landcover_wetland") {
    return w.forest;
  }
  if (id === "road_area_pattern") return w.road;
  return w.area;
}

function lineColor(id: string, w: MapColors): string {
  if (id.startsWith("waterway")) return w.water;
  if (id.startsWith("boundary")) return w.boundary;
  if (id === "park_outline") return w.park;
  if (id.includes("rail")) return w.rail;
  if (id.includes("casing")) return w.roadCasing;
  if (/motorway|trunk|primary|secondary|tertiary|link/.test(id)) return w.majorRoad;
  return w.road;
}
