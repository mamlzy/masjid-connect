import type { GeoJSONSource, Map as MapLibre, TransformStyleFunction } from "maplibre-gl";
import type * as React from "react";
import { useEffect, useRef } from "react";

import { FONT_TEBAL, PANDANGAN_AWAL, STYLE_URL, WARNA_PETA, type Tema } from "@/lib/peta/config";
import type { FokusPeta } from "@/lib/peta/fokus";
import { warnaiStyle } from "@/lib/peta/warnai-style";

type Style = Parameters<TransformStyleFunction>[1];
type Layer = Style["layers"][number];
type Filter = NonNullable<Extract<Layer, { type: "circle" }>["filter"]>;
type DataGeoJson = Parameters<GeoJSONSource["setData"]>[0];

export interface Pandangan {
  batas: { barat: number; selatan: number; timur: number; utara: number };
  zoom: number;
}

export interface PinPeta {
  id: string;
  nama: string;
  status: "usulan" | "terverifikasi";
  /** Punya Kajian aktif: pin lebih besar dan pekat. */
  adaKajian: boolean;
  lokasi: { lng: number; lat: number };
}

export interface ClusterPeta {
  jumlah: number;
  lokasi: { lng: number; lat: number };
}

interface Props {
  tema: Tema;
  tempat: PinPeta[];
  cluster: ClusterPeta[];
  terpilih: string | null;
  onPandanganBerubah: (pandangan: Pandangan) => void;
  onPilih: (id: string | null) => void;
  /** Tinggi bottom sheet: kamera dan atribusi digeser agar tidak tertutup. */
  ruangBawah: number;
  /** Pandangan awal; default Jakarta Pusat (`PANDANGAN_AWAL`). */
  awal?: { lng: number; lat: number; zoom: number };
  /**
   * Setiap kali berubah, kamera terbang ke titik ini (misal "Lokasi saya"), atau menyesuaikan
   * ke batas area (hasil pencarian alamat) dengan zoom paling dekat `zoomMaks`.
   */
  fokus?: FokusPeta | null;
  /** Titik tengah peta setelah digeser, untuk memilih titik dengan pin di tengah. */
  onTengahBerubah?: (lokasi: { lng: number; lat: number }) => void;
}

const SUMBER = "tempat";
const LAYER_KETUK = ["tempat-cluster", "tempat-pin"];
/** Jarak tepi saat menyesuaikan ke batas area, supaya tepi area tidak menempel ke tepi peta. */
const PADDING_BATAS = 32;

/**
 * Peta MapLibre dengan layer Tempat sendiri. Hanya dibuat di browser: maplibre-gl
 * menyentuh `window`, jadi modulnya di-import dinamis di dalam effect.
 */
export function PetaTempat(props: Props) {
  const wadah = useRef<HTMLElement>(null);
  const peta = useRef<MapLibre | null>(null);
  // Penerbangan `fokus` yang sedang berjalan (0 = tidak ada). Perubahan `ruangBawah` selama
  // itu ditunda sampai mendarat: animasi padding akan memotong penerbangannya, karena MapLibre
  // hanya menjalankan satu animasi kamera sekaligus.
  const terbang = useRef(0);
  const hitungTerbang = useRef(0);
  const ruangTertunda = useRef<number | null>(null);
  // Nilai terbaru untuk handler yang dipasang sekali dan untuk transformStyle.
  const terkini = useRef(props);
  useEffect(() => {
    terkini.current = props;
  });

  useEffect(() => {
    let batal = false;
    void (async () => {
      const [maplibre, { default: workerUrl }] = await Promise.all([
        import("maplibre-gl"),
        import("maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"),
      ]);
      if (batal || !wadah.current) return;
      maplibre.setWorkerUrl(workerUrl);

      const map = new maplibre.Map({
        container: wadah.current,
        style: STYLE_URL,
        transformStyle: (_lama, baru) => tambahLayerTempat(baru, terkini.current),
        ...(terkini.current.awal
          ? {
              center: [terkini.current.awal.lng, terkini.current.awal.lat] as [number, number],
              zoom: terkini.current.awal.zoom,
            }
          : PANDANGAN_AWAL),
        attributionControl: { compact: true },
        dragRotate: false,
        pitchWithRotate: false,
      });
      map.touchZoomRotate.disableRotation();
      map.setPadding({ top: 0, right: 0, left: 0, bottom: terkini.current.ruangBawah });
      peta.current = map;

      const laporPandangan = () => {
        const b = map.getBounds();
        terkini.current.onPandanganBerubah({
          batas: {
            barat: Math.max(-180, b.getWest()),
            selatan: Math.max(-90, b.getSouth()),
            timur: Math.min(180, b.getEast()),
            utara: Math.min(90, b.getNorth()),
          },
          zoom: map.getZoom(),
        });
        const tengah = map.getCenter();
        terkini.current.onTengahBerubah?.({ lng: tengah.lng, lat: tengah.lat });
      };
      map.on("load", laporPandangan);
      map.on("moveend", laporPandangan);
      map.on("moveend", (e) => {
        // `fokus` dari eventData `flyTo`/`fitBounds` di bawah, ikut di setiap event-nya.
        if ((e as { fokus?: number }).fokus === terbang.current) terbang.current = 0;
        const bawah = ruangTertunda.current;
        if (terbang.current || bawah === null || map.isMoving()) return;
        ruangTertunda.current = null;
        map.easeTo({ padding: { top: 0, right: 0, left: 0, bottom: bawah } });
      });

      map.on("click", (e) => {
        // Kotak ketuk 24 px agar pin kecil tetap mudah disentuh jari.
        const { x, y } = e.point;
        const [fitur] = map.queryRenderedFeatures(
          [
            [x - 12, y - 12],
            [x + 12, y + 12],
          ],
          { layers: LAYER_KETUK },
        );
        if (!fitur) return terkini.current.onPilih(null);
        if (fitur.layer.id === "tempat-cluster" && fitur.geometry.type === "Point") {
          const [lng, lat] = fitur.geometry.coordinates as [number, number];
          map.easeTo({ center: [lng, lat], zoom: map.getZoom() + 2 });
          return;
        }
        terkini.current.onPilih(String(fitur.properties.id));
      });
      for (const layer of LAYER_KETUK) {
        map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
      }
    })();
    return () => {
      batal = true;
      peta.current?.remove();
      peta.current = null;
    };
  }, []);

  // Data dari API.
  useEffect(() => {
    const sumber = peta.current?.getSource<GeoJSONSource>(SUMBER);
    sumber?.setData(keGeoJson(props.tempat, props.cluster));
  }, [props.tempat, props.cluster]);

  // Pin terpilih.
  useEffect(() => {
    const map = peta.current;
    if (map?.getLayer("tempat-terpilih")) {
      map.setFilter("tempat-terpilih", filterTerpilih(props.terpilih));
    }
  }, [props.terpilih]);

  // Terang/gelap: ganti style; transformStyle memasang ulang layer Tempat.
  const temaAwal = useRef(props.tema);
  useEffect(() => {
    if (props.tema === temaAwal.current) return;
    temaAwal.current = props.tema;
    peta.current?.setStyle(STYLE_URL, {
      transformStyle: (_lama, baru) => tambahLayerTempat(baru, terkini.current),
    });
  }, [props.tema]);

  useEffect(() => {
    const fokus = props.fokus;
    const map = peta.current;
    if (!fokus || !map) return;
    // Ditandai di event-nya, supaya `moveend` penerbangan ini bisa dikenali.
    const id = ++hitungTerbang.current;
    terbang.current = id;
    if ("batas" in fokus) {
      const { barat, selatan, timur, utara } = fokus.batas;
      map.fitBounds(
        [
          [barat, selatan],
          [timur, utara],
        ],
        { maxZoom: fokus.zoomMaks, padding: PADDING_BATAS },
        { fokus: id },
      );
    } else {
      map.flyTo({ center: [fokus.lng, fokus.lat], zoom: fokus.zoom }, { fokus: id });
    }
    // Tidak ada yang bergerak (sudah di sana, atau batas tidak muat): tidak ada yang ditunggu.
    if (terbang.current === id && !map.isMoving()) terbang.current = 0;
  }, [props.fokus]);

  useEffect(() => {
    const map = peta.current;
    if (!map) return;
    if (terbang.current) {
      ruangTertunda.current = props.ruangBawah;
      return;
    }
    ruangTertunda.current = null;
    map.easeTo({ padding: { top: 0, right: 0, left: 0, bottom: props.ruangBawah } });
  }, [props.ruangBawah]);

  return (
    // MapLibre memberi wadahnya `position: relative`, jadi posisi diatur pembungkusnya.
    <div
      className="absolute inset-0 [&_.maplibregl-ctrl-bottom-left]:bottom-(--peta-ruang-bawah)! [&_.maplibregl-ctrl-bottom-right]:bottom-(--peta-ruang-bawah)!"
      style={{ "--peta-ruang-bawah": `${props.ruangBawah}px` } as React.CSSProperties}
    >
      <section ref={wadah} className="size-full" aria-label="Peta Tempat kajian" />
    </div>
  );
}

function filterTerpilih(id: string | null) {
  return ["==", ["get", "id"], id ?? ""] as Filter;
}

function keGeoJson(tempat: PinPeta[], cluster: ClusterPeta[]): DataGeoJson {
  return {
    type: "FeatureCollection",
    features: [
      ...cluster.map((c) => ({
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: [c.lokasi.lng, c.lokasi.lat] },
        properties: { jumlah: c.jumlah },
      })),
      ...tempat.map((t) => ({
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: [t.lokasi.lng, t.lokasi.lat] },
        properties: { id: t.id, nama: t.nama, status: t.status, adaKajian: t.adaKajian },
      })),
    ],
  };
}

/** Style dasar yang diwarnai ulang, ditambah sumber dan layer Tempat di paling atas. */
function tambahLayerTempat(style: Style, p: Props): Style {
  const w = WARNA_PETA[p.tema];
  const usulan = ["==", ["get", "status"], "usulan"];
  const adaKajian = ["==", ["get", "adaKajian"], true];
  const layers: Layer[] = [
    {
      id: "tempat-cluster",
      type: "circle",
      source: SUMBER,
      filter: ["has", "jumlah"],
      paint: {
        "circle-color": w.primer,
        "circle-radius": ["step", ["get", "jumlah"], 17, 10, 21, 100, 26, 1000, 31],
        "circle-stroke-color": w.permukaan,
        "circle-stroke-width": 3,
      },
    },
    {
      id: "tempat-cluster-jumlah",
      type: "symbol",
      source: SUMBER,
      filter: ["has", "jumlah"],
      layout: {
        "text-field": ["to-string", ["get", "jumlah"]],
        "text-font": FONT_TEBAL,
        "text-size": 13,
        "text-allow-overlap": true,
      },
      paint: { "text-color": w.diAtasPrimer },
    },
    {
      id: "tempat-terpilih",
      type: "circle",
      source: SUMBER,
      filter: filterTerpilih(p.terpilih),
      paint: { "circle-color": w.primer, "circle-opacity": 0.25, "circle-radius": 20 },
    },
    {
      id: "tempat-pin",
      type: "circle",
      source: SUMBER,
      filter: ["!", ["has", "jumlah"]],
      // Pin ber-Kajian digambar di atas pin lain.
      layout: { "circle-sort-key": ["case", adaKajian, 1, 0] },
      paint: {
        // Usulan: isi permukaan dan garis tipis, lebih redup dari Terverifikasi.
        // Tempat dengan Kajian aktif lebih besar; tanpa Kajian lebih kecil dan pudar.
        "circle-color": ["case", usulan, w.permukaan, w.primer],
        "circle-radius": [
          "interpolate",
          ["linear"],
          ["zoom"],
          10,
          ["case", adaKajian, 8, 5],
          16,
          ["case", adaKajian, 12, 7.5],
        ],
        "circle-stroke-color": ["case", usulan, w.primer, w.permukaan],
        "circle-stroke-width": ["case", usulan, 2, adaKajian, 3, 2],
        "circle-opacity": ["case", usulan, 0.85, adaKajian, 1, 0.7],
        "circle-stroke-opacity": ["case", usulan, 0.55, 1],
      },
    },
    {
      id: "tempat-nama",
      type: "symbol",
      source: SUMBER,
      minzoom: 14,
      filter: ["!", ["has", "jumlah"]],
      layout: {
        "text-field": ["get", "nama"],
        "text-font": FONT_TEBAL,
        "text-size": 12,
        "text-offset": [0, 1.1],
        "text-anchor": "top",
        "text-max-width": 10,
        "text-optional": true,
      },
      paint: {
        "text-color": ["case", usulan, w.redup, w.primerTinta],
        "text-halo-color": w.latar,
        "text-halo-width": 1.5,
      },
    },
  ] as Layer[];

  const dasar = warnaiStyle(style, w);
  return {
    ...dasar,
    sources: {
      ...dasar.sources,
      [SUMBER]: { type: "geojson", data: keGeoJson(p.tempat, p.cluster) },
    },
    layers: [...dasar.layers, ...layers],
  };
}
