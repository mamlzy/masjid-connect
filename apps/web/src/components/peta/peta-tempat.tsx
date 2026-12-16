import type { GeoJSONSource, Map as MapLibre, TransformStyleFunction } from "maplibre-gl";
import type * as React from "react";
import { useEffect, useRef } from "react";

import { BOLD_FONT, INITIAL_VIEW, STYLE_URL, MAP_COLORS, type Theme } from "@/lib/peta/config";
import type { Bounds, MapFocus } from "@/lib/peta/fokus";
import { colorStyle } from "@/lib/peta/warnai-style";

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
  /** Punya Kajian aktif: pin lebih besar dan pekat. */
  hasLecture: boolean;
  location: { lng: number; lat: number };
}

export interface MapCluster {
  count: number;
  location: { lng: number; lat: number };
}

interface Props {
  theme: Theme;
  places: MapPin[];
  clusters: MapCluster[];
  selected: string | null;
  onViewChange: (view: View) => void;
  onSelect: (id: string | null) => void;
  /** Tinggi bottom sheet: kamera dan atribusi digeser agar tidak tertutup. */
  bottomSpace: number;
  /** Pandangan awal; default Jakarta Pusat (`PANDANGAN_AWAL`). */
  start?: { lng: number; lat: number; zoom: number };
  /**
   * Setiap kali berubah, kamera terbang ke titik ini (misal "Lokasi saya"), atau menyesuaikan
   * ke batas area (hasil pencarian alamat) dengan zoom paling dekat `zoomMaks`.
   */
  focus?: MapFocus | null;
  /** Titik tengah peta setelah digeser, untuk memilih titik dengan pin di tengah. */
  onCenterChange?: (location: { lng: number; lat: number }) => void;
}

const SOURCE = "places";
const TAP_LAYERS = ["tempat-cluster", "tempat-pin"];
/** Jarak tepi saat menyesuaikan ke batas area, supaya tepi area tidak menempel ke tepi peta. */
const BOUNDS_PADDING = 32;

/**
 * Peta MapLibre dengan layer Tempat sendiri. Hanya dibuat di browser: maplibre-gl
 * menyentuh `window`, jadi modulnya di-import dinamis di dalam effect.
 */
export function PlaceMap(props: Props) {
  const container = useRef<HTMLElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  // Penerbangan `fokus` yang sedang berjalan (0 = tidak ada). Perubahan `ruangBawah` selama
  // itu ditunda sampai mendarat: animasi padding akan memotong penerbangannya, karena MapLibre
  // hanya menjalankan satu animasi kamera sekaligus.
  const fly = useRef(0);
  const computeFlight = useRef(0);
  const pendingSpace = useRef<number | null>(null);
  // Nilai terbaru untuk handler yang dipasang sekali dan untuk transformStyle.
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
        // `fokus` dari eventData `flyTo`/`fitBounds` di bawah, ikut di setiap event-nya.
        if ((e as { focus?: number }).focus === fly.current) fly.current = 0;
        const bottom = pendingSpace.current;
        if (fly.current || bottom === null || map.isMoving()) return;
        pendingSpace.current = null;
        map.easeTo({ padding: { top: 0, right: 0, left: 0, bottom } });
      });

      map.on("click", (e) => {
        // Kotak ketuk 24 px agar pin kecil tetap mudah disentuh jari.
        const { x, y } = e.point;
        const [feature] = map.queryRenderedFeatures(
          [
            [x - 12, y - 12],
            [x + 12, y + 12],
          ],
          { layers: TAP_LAYERS },
        );
        if (!feature) return current.current.onSelect(null);
        if (feature.layer.id === "tempat-cluster" && feature.geometry.type === "Point") {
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

  // Data dari API.
  useEffect(() => {
    const source = mapRef.current?.getSource<GeoJSONSource>(SOURCE);
    source?.setData(toGeoJson(props.places, props.clusters));
  }, [props.places, props.clusters]);

  // Pin terpilih.
  useEffect(() => {
    const map = mapRef.current;
    if (map?.getLayer("tempat-terpilih")) {
      map.setFilter("tempat-terpilih", selectedFilter(props.selected));
    }
  }, [props.selected]);

  // Terang/gelap: ganti style; transformStyle memasang ulang layer Tempat.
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
    // Ditandai di event-nya, supaya `moveend` penerbangan ini bisa dikenali.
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
    // Tidak ada yang bergerak (sudah di sana, atau batas tidak muat): tidak ada yang ditunggu.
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
    // MapLibre memberi wadahnya `position: relative`, jadi posisi diatur pembungkusnya.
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
        properties: { count: c.count },
      })),
      ...places.map((t) => ({
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: [t.location.lng, t.location.lat] },
        properties: { id: t.id, name: t.name, status: t.status, hasLecture: t.hasLecture },
      })),
    ],
  };
}

/** Style dasar yang diwarnai ulang, ditambah sumber dan layer Tempat di paling atas. */
function addPlaceLayers(style: Style, p: Props): Style {
  const w = MAP_COLORS[p.theme];
  const proposal = ["==", ["get", "status"], "proposed"];
  const hasLecture = ["==", ["get", "hasLecture"], true];
  const layers: Layer[] = [
    {
      id: "tempat-cluster",
      type: "circle",
      source: SOURCE,
      filter: ["has", "count"],
      paint: {
        "circle-color": w.primer,
        "circle-radius": ["step", ["get", "count"], 17, 10, 21, 100, 26, 1000, 31],
        "circle-stroke-color": w.permukaan,
        "circle-stroke-width": 3,
      },
    },
    {
      id: "tempat-cluster-jumlah",
      type: "symbol",
      source: SOURCE,
      filter: ["has", "count"],
      layout: {
        "text-field": ["to-string", ["get", "count"]],
        "text-font": BOLD_FONT,
        "text-size": 13,
        "text-allow-overlap": true,
      },
      paint: { "text-color": w.diAtasPrimer },
    },
    {
      id: "tempat-terpilih",
      type: "circle",
      source: SOURCE,
      filter: selectedFilter(p.selected),
      paint: { "circle-color": w.primer, "circle-opacity": 0.25, "circle-radius": 20 },
    },
    {
      id: "tempat-pin",
      type: "circle",
      source: SOURCE,
      filter: ["!", ["has", "count"]],
      // Pin ber-Kajian digambar di atas pin lain.
      layout: { "circle-sort-key": ["case", hasLecture, 1, 0] },
      paint: {
        // Usulan: isi permukaan dan garis tipis, lebih redup dari Terverifikasi.
        // Tempat dengan Kajian aktif lebih besar; tanpa Kajian lebih kecil dan pudar.
        "circle-color": ["case", proposal, w.permukaan, w.primer],
        "circle-radius": [
          "interpolate",
          ["linear"],
          ["zoom"],
          10,
          ["case", hasLecture, 8, 5],
          16,
          ["case", hasLecture, 12, 7.5],
        ],
        "circle-stroke-color": ["case", proposal, w.primer, w.permukaan],
        "circle-stroke-width": ["case", proposal, 2, hasLecture, 3, 2],
        "circle-opacity": ["case", proposal, 0.85, hasLecture, 1, 0.7],
        "circle-stroke-opacity": ["case", proposal, 0.55, 1],
      },
    },
    {
      id: "tempat-nama",
      type: "symbol",
      source: SOURCE,
      minzoom: 14,
      filter: ["!", ["has", "count"]],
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
        "text-color": ["case", proposal, w.redup, w.primerTinta],
        "text-halo-color": w.latar,
        "text-halo-width": 1.5,
      },
    },
  ] as Layer[];

  const base = colorStyle(style, w);
  return {
    ...base,
    sources: {
      ...base.sources,
      [SOURCE]: { type: "geojson", data: toGeoJson(p.places, p.clusters) },
    },
    layers: [...base.layers, ...layers],
  };
}
