import type { Outputs } from "@/lib/orpc";

export type DetailTempat = Outputs["tempat"]["detail"];
export type KajianTempat = DetailTempat["kajian"][number];
export type SesiTempat = KajianTempat["sesi"][number];
export type PemateriRingkas = DetailTempat["pemateri"][number];

export const NAMA_JENIS_TEMPAT = {
  masjid: "Masjid",
  musholla: "Musholla",
  gedung: "Gedung",
  ruang_terbuka: "Ruang Terbuka",
} as const;

export const NAMA_SHOLAT = {
  subuh: "Subuh",
  dzuhur: "Dzuhur",
  ashar: "Ashar",
  maghrib: "Maghrib",
  isya: "Isya",
} as const;

export const NAMA_FASILITAS = {
  parkir_motor: "Parkir motor",
  parkir_mobil: "Parkir mobil",
  area_akhwat: "Area akhwat",
  ac: "AC",
  tempat_wudhu: "Tempat wudhu",
} as const;

const GELAR_SINGKAT: Record<string, string> = { Ustadz: "Ust.", Ustadzah: "Ustdzh." };

/** "Ust. Ahmad Fauzan"; gelar yang dikenal disingkat seperti di poster. */
export function namaPemateri(p: Pick<PemateriRingkas, "gelar" | "nama">): string {
  if (!p.gelar) return p.nama;
  return `${GELAR_SINGKAT[p.gelar] ?? p.gelar} ${p.nama}`;
}

/** Deep link rute ke koordinat Tempat. */
export function linkRute(lokasi: { lat: number; lng: number }) {
  const { lat, lng } = lokasi;
  return {
    googleMaps: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
    waze: `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`,
  };
}

/** Jarak lingkaran besar dalam meter. */
export function jarakMeter(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

/** "350 m", "1,2 km", "12 km". */
export function formatJarak(meter: number): string {
  if (meter < 1000) return `${Math.round(meter / 10) * 10} m`;
  const km = meter / 1000;
  return `${km.toLocaleString("id-ID", { maximumFractionDigits: km < 10 ? 1 : 0 })} km`;
}

/** "15 Des". Tanggal lokal Tempat, tanpa ikut zona runtime. */
export function formatTanggalPendek(tanggal: string): string {
  const [y, m, d] = tanggal.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}
