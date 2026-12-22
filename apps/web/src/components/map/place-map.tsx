import type { GeoJSONSource, Map as MapLibre, TransformStyleFunction } from "maplibre-gl";
import type * as React from "react";
import { useEffect, useRef } from "react";

import { colorStyle } from "@/lib/map/color-style";
import { BOLD_FONT, INITIAL_VIEW, STYLE_URL, MAP_COLORS, type Theme } from "@/lib/map/config";
import type { Bounds, MapFocus } from "@/lib/map/focus";

type Style = Parameters<TransformStyleFunction>[1];
type Layer = Style["layers"][number];
type Filter = NonNullable<Extract<Layer, { type: "circle" }>["filter"]>;
type DataGeoJson = Parameters<GeoJSONSource["setData"]>[0];

export interface View {
  bounds: Bounds;
  zoom: number;
}

export interface MapPin {
  id: string;
  name: string;
  status: "proposed" | "verified";
  /** Has an active Lecture: bigger, solid pin. */
  hasLecture: boolean;
  location: { lng: number; lat: number };
}

export interface MapCluster {
  /** All Places in the cluster. */
  count: number;
  /** Places with a matching Lecture: the label. 0: small and faded, no label. */
  withLecture: number;
  location: { lng: number; lat: number };
}

interface Props {
  theme: Theme;
  places: MapPin[];
  clusters: MapCluster[];
  selected: string | null;
  onViewChange: (view: View) => void;
  onSelect: (id: string | null) => void;
  /** Bottom sheet height: the camera and attribution shift so they aren't covered. */
  bottomSpace: number;
  /** Initial view; defaults to Central Jakarta (`INITIAL_VIEW`). */
  start?: { lng: number; lat: number; zoom: number };
  /**
   * Each time it changes, the camera flies to this point (e.g. "Lokasi saya"), or fits to the
   * area bounds (an address search result) with `maxZoom` as the closest zoom.
   */
  focus?: MapFocus | null;
  /** Map center after a pan, for picking a point with the pin in the middle. */
  onCenterChange?: (location: { lng: number; lat: number }) => void;
}

const SOURCE = "places";
const TAP_LAYERS = ["place-cluster-faded", "place-cluster", "place-pin"];
/** Padding when fitting to area bounds, so the area's edges don't touch the map's edges. */
const BOUNDS_PADDING = 32;

/**
 * MapLibre map with our own Places layer. Created only in the browser: maplibre-gl
 * touches `window`, so the module is imported dynamically inside an effect.
 */
export function PlaceMap(props: Props) {
  const container = useRef<HTMLElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  // The `focus` flight in progress (0 = none). `bottomSpace` changes during it wait until it
  // lands: a padding animation would cut the flight short, because MapLibre runs only one
  // camera animation at a time.
  const fly = useRef(0);
  const computeFlight = useRef(0);
  const pendingSpace = useRef<number | null>(null);
  // Latest values for handlers attached once and for transformStyle.
  const current = useRef(props);
  useEffect(() => {
    current.current = props;
  });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [maplibre, { default: workerUrl }] = await Promise.all([
        import("maplibre-gl"),
        import("maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"),
      ]);
      if (cancelled || !container.current) return;
      maplibre.setWorkerUrl(workerUrl);

      const map = new maplibre.Map({
        container: container.current,
        style: STYLE_URL,
        transformStyle: (_old, next) => addPlaceLayers(next, current.current),
        ...(current.current.start
          ? {
              center: [current.current.start.lng, current.current.start.lat] as [number, number],
              zoom: current.current.start.zoom,
            }
          : INITIAL_VIEW),
        attributionControl: { compact: true },
        dragRotate: false,
        pitchWithRotate: false,
      });
      map.touchZoomRotate.disableRotation();
      map.setPadding({ top: 0, right: 0, left: 0, bottom: current.current.bottomSpace });
      mapRef.current = map;

      const reportView = () => {
        const b = map.getBounds();
        current.current.onViewChange({
          bounds: {
            west: Math.max(-180, b.getWest()),
            south: Math.max(-90, b.getSouth()),
            east: Math.min(180, b.getEast()),
            north: Math.min(90, b.getNorth()),
          },
          zoom: map.getZoom(),
        });
        const center = map.getCenter();
        current.current.onCenterChange?.({ lng: center.lng, lat: center.lat });
      };
      map.on("load", reportView);
      map.on("moveend", reportView);
      map.on("moveend", (e) => {
        // `focus` from the `flyTo`/`fitBounds` eventData below, carried on each of its events.
        if ((e as { focus?: number }).focus === fly.current) fly.current = 0;
        const bottom = pendingSpace.current;
        if (fly.current || bottom === null || map.isMoving()) return;
        pendingSpace.current = null;
        map.easeTo({ padding: { top: 0, right: 0, left: 0, bottom } });
      });

      map.on("click", (e) => {
        // 24 px tap box so small pins stay easy to touch.
        const { x, y } = e.point;
        const [feature] = map.queryRenderedFeatures(
          [
            [x - 12, y - 12],
            [x + 12, y + 12],
          ],
          { layers: TAP_LAYERS },
        );
        if (!feature) return current.current.onSelect(null);
        if ("count" in feature.properties && feature.geometry.type === "Point") {
          const [lng, lat] = feature.geometry.coordinates as [number, number];
          map.easeTo({ center: [lng, lat], zoom: map.getZoom() + 2 });
          return;
        }
        current.current.onSelect(String(feature.properties.id));
      });
      for (const layer of TAP_LAYERS) {
        map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
      }
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  // Data from the API.
  useEffect(() => {
    const source = mapRef.current?.getSource<GeoJSONSource>(SOURCE);
    source?.setData(toGeoJson(props.places, props.clusters));
  }, [props.places, props.clusters]);

  // Selected pin.
  useEffect(() => {
    const map = mapRef.current;
    if (map?.getLayer("selected-place")) {
      map.setFilter("selected-place", selectedFilter(props.selected));
    }
  }, [props.selected]);

  // Light/dark: swap the style; transformStyle re-adds the Places layer.
  const initialTheme = useRef(props.theme);
  useEffect(() => {
    if (props.theme === initialTheme.current) return;
    initialTheme.current = props.theme;
    mapRef.current?.setStyle(STYLE_URL, {
      transformStyle: (_old, next) => addPlaceLayers(next, current.current),
    });
  }, [props.theme]);

  useEffect(() => {
    const focus = props.focus;
    const map = mapRef.current;
    if (!focus || !map) return;
    // Tagged on its events, so this flight's `moveend` can be recognized.
    const id = ++computeFlight.current;
    fly.current = id;
    if ("bounds" in focus) {
      const { west, south, east, north } = focus.bounds;
      map.fitBounds(
        [
          [west, south],
          [east, north],
        ],
        { maxZoom: focus.maxZoom, padding: BOUNDS_PADDING },
        { focus: id },
      );
    } else {
      map.flyTo({ center: [focus.lng, focus.lat], zoom: focus.zoom }, { focus: id });
    }
    // Nothing moves (already there, or the bounds don't fit): nothing to wait for.
    if (fly.current === id && !map.isMoving()) fly.current = 0;
  }, [props.focus]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (fly.current) {
      pendingSpace.current = props.bottomSpace;
      return;
    }
    pendingSpace.current = null;
    map.easeTo({ padding: { top: 0, right: 0, left: 0, bottom: props.bottomSpace } });
  }, [props.bottomSpace]);

  return (
    // MapLibre gives its container `position: relative`, so the wrapper handles positioning.
    <div
      className="absolute inset-0 [&_.maplibregl-ctrl-bottom-left]:bottom-(--peta-ruang-bawah)! [&_.maplibregl-ctrl-bottom-right]:bottom-(--peta-ruang-bawah)!"
      style={{ "--peta-ruang-bawah": `${props.bottomSpace}px` } as React.CSSProperties}
    >
      <section ref={container} className="size-full" aria-label="Peta Tempat kajian" />
    </div>
  );
}

function selectedFilter(id: string | null) {
  return ["==", ["get", "id"], id ?? ""] as Filter;
}

function toGeoJson(places: MapPin[], clusters: MapCluster[]): DataGeoJson {
  return {
    type: "FeatureCollection",
    features: [
      ...clusters.map((c) => ({
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: [c.location.lng, c.location.lat] },
        properties: { count: c.count, withLecture: c.withLecture },
      })),
      ...places.map((place) => ({
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: [place.location.lng, place.location.lat] },
        properties: {
          id: place.id,
          name: place.name,
          status: place.status,
          hasLecture: place.hasLecture,
        },
      })),
    ],
  };
}

/** The recolored base style, plus the Places source and layers on top. */
function addPlaceLayers(style: Style, p: Props): Style {
  const colors = MAP_COLORS[p.theme];
  const proposal = ["==", ["get", "status"], "proposed"];
  const hasLecture = ["==", ["get", "hasLecture"], true];
  const isCluster = ["has", "count"];
  const clusterWithLecture = ["all", isCluster, [">", ["get", "withLecture"], 0]];
  const layers: Layer[] = [
    // Clusters without a matching Lecture come first, so the others are drawn above them.
    {
      id: "place-cluster-faded",
      type: "circle",
      source: SOURCE,
      filter: ["all", isCluster, ["==", ["get", "withLecture"], 0]],
      paint: {
        "circle-color": colors.primary,
        "circle-radius": ["step", ["get", "count"], 8, 100, 10, 1000, 12],
        "circle-opacity": 0.35,
        "circle-stroke-color": colors.surface,
        "circle-stroke-width": 2,
        "circle-stroke-opacity": 0.6,
      },
    },
    {
      id: "place-cluster",
      type: "circle",
      source: SOURCE,
      filter: clusterWithLecture,
      paint: {
        "circle-color": colors.primary,
        "circle-radius": ["step", ["get", "withLecture"], 17, 10, 21, 100, 26, 1000, 31],
        "circle-stroke-color": colors.surface,
        "circle-stroke-width": 3,
      },
    },
    {
      id: "place-cluster-count",
      type: "symbol",
      source: SOURCE,
      filter: clusterWithLecture,
      layout: {
        "text-field": ["to-string", ["get", "withLecture"]],
        "text-font": BOLD_FONT,
        "text-size": 13,
        "text-allow-overlap": true,
      },
      paint: { "text-color": colors.onPrimary },
    },
    {
      id: "selected-place",
      type: "circle",
      source: SOURCE,
      filter: selectedFilter(p.selected),
      paint: { "circle-color": colors.primary, "circle-opacity": 0.25, "circle-radius": 20 },
    },
    {
      id: "place-pin",
      type: "circle",
      source: SOURCE,
      filter: ["!", isCluster],
      // Pins with Lectures are drawn above other pins.
      layout: { "circle-sort-key": ["case", hasLecture, 1, 0] },
      paint: {
        // Proposed: surface fill and a thin outline, dimmer than Verified.
        // Places with an active Lecture are bigger; without one, smaller and faded.
        "circle-color": ["case", proposal, colors.surface, colors.primary],
        "circle-radius": [
          "interpolate",
          ["linear"],
          ["zoom"],
          10,
          ["case", hasLecture, 8, 5],
          16,
          ["case", hasLecture, 12, 7.5],
        ],
        "circle-stroke-color": ["case", proposal, colors.primary, colors.surface],
        "circle-stroke-width": ["case", proposal, 2, hasLecture, 3, 2],
        "circle-opacity": ["case", proposal, 0.85, hasLecture, 1, 0.7],
        "circle-stroke-opacity": ["case", proposal, 0.55, 1],
      },
    },
    {
      id: "place-name",
      type: "symbol",
      source: SOURCE,
      minzoom: 14,
      filter: ["!", isCluster],
      layout: {
        "text-field": ["get", "name"],
        "text-font": BOLD_FONT,
        "text-size": 12,
        "text-offset": [0, 1.1],
        "text-anchor": "top",
        "text-max-width": 10,
        "text-optional": true,
      },
      paint: {
        "text-color": ["case", proposal, colors.muted, colors.primaryInk],
        "text-halo-color": colors.background,
        "text-halo-width": 1.5,
      },
    },
  ] as Layer[];

  const base = colorStyle(style, colors);
  return {
    ...base,
    sources: {
      ...base.sources,
      [SOURCE]: { type: "geojson", data: toGeoJson(p.places, p.clusters) },
    },
    layers: [...base.layers, ...layers],
  };
}
