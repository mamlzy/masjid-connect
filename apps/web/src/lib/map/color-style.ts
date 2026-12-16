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
export function colorStyle(style: Style, colors: MapColors): Style {
  return { ...style, layers: style.layers.map((layer) => colorLayer(layer, colors)) };
}

function colorLayer(layer: Layer, colors: MapColors): Layer {
  const id = layer.id;
  switch (layer.type) {
    case "background":
      return { ...layer, paint: { ...layer.paint, "background-color": colors.background } };
    case "raster":
      // Natural Earth relief at low zoom: keep it faint so it doesn't look dirty.
      return {
        ...layer,
        paint: { ...layer.paint, "raster-opacity": 0.08, "raster-saturation": -1 },
      };
    case "fill":
      return { ...layer, paint: { ...layer.paint, "fill-color": fillColor(id, colors) } };
    case "fill-extrusion":
      return { ...layer, paint: { ...layer.paint, "fill-extrusion-color": colors.building } };
    case "line":
      return { ...layer, paint: { ...layer.paint, "line-color": lineColor(id, colors) } };
    case "symbol": {
      const paint = {
        ...layer.paint,
        "text-color": id.startsWith("water") ? colors.waterLabel : colors.label,
        "text-halo-color": colors.labelHalo,
      };
      if (!POI.has(id)) return { ...layer, paint };
      return {
        ...layer,
        filter: [
          "all",
          layer.filter ?? true,
          ["!=", ["get", "class"], "place_of_worship"],
        ] as Filter,
        paint: { ...paint, "icon-opacity": 0.35, "text-opacity": 0.5, "text-color": colors.muted },
      };
    }
    default:
      return layer;
  }
}

function fillColor(id: string, colors: MapColors): string {
  if (id === "water") return colors.water;
  if (id.startsWith("building")) return colors.building;
  if (id === "park" || id === "landcover_grass" || id.startsWith("landuse_pitch"))
    return colors.park;
  if (id === "landcover_wood" || id === "landuse_cemetery" || id === "landcover_wetland") {
    return colors.forest;
  }
  if (id === "road_area_pattern") return colors.road;
  return colors.area;
}

function lineColor(id: string, colors: MapColors): string {
  if (id.startsWith("waterway")) return colors.water;
  if (id.startsWith("boundary")) return colors.boundary;
  if (id === "park_outline") return colors.park;
  if (id.includes("rail")) return colors.rail;
  if (id.includes("casing")) return colors.roadCasing;
  if (/motorway|trunk|primary|secondary|tertiary|link/.test(id)) return colors.majorRoad;
  return colors.road;
}
