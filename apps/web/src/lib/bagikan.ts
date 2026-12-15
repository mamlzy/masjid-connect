import { namaHari, type Hari } from "@workspace/jadwal";

import { API_URL } from "@/lib/orpc";
import { formatTanggalPendek } from "@/lib/tempat";

export type IsiBagikan = { judul: string; teks: string; url: string };

/**
 * Bagikan lewat Web Share API (lembar bagikan HP). Bila tidak tersedia, buka WhatsApp
 * dengan teks dan link. Link-nya menampilkan gambar preview dari meta Open Graph.
 */
export async function bagikan({ judul, teks, url }: IsiBagikan): Promise<void> {
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title: judul, text: teks, url });
      return;
    } catch (e) {
      // Ditutup pengguna: selesai. Gagal karena hal lain: pakai WhatsApp.
      if ((e as DOMException).name === "AbortError") return;
    }
  }
  window.open(linkWhatsApp(`${teks}\n${url}`), "_blank", "noopener,noreferrer");
}

export function linkWhatsApp(teks: string): string {
  return `https://wa.me/?text=${encodeURIComponent(teks)}`;
}

/** URL absolut halaman di web ini (untuk dibagikan). */
export function urlHalaman(path: string): string {
  return new URL(path, window.location.origin).toString();
}

/** "Kamis, 17 Des". */
export function tanggalSesi(sesi: { hari: Hari; tanggal: string }): string {
  return `${namaHari(sesi.hari)}, ${formatTanggalPendek(sesi.tanggal)}`;
}

type Og = { judul: string; deskripsi: string; versi: string };

/**
 * Meta Open Graph untuk `head()` sebuah route. Gambarnya dibuat API server
 * (`/og/<jenis>/<id>.png`); `?v=` berganti saat datanya berubah, jadi WhatsApp
 * mengambil gambar baru.
 */
export function metaOg(jenis: "kajian" | "tempat", id: string, og: Og) {
  const gambar = `${API_URL}/og/${jenis}/${id}.png?v=${og.versi}`;
  return [
    { title: `${og.judul} · Masjid Connect` },
    { name: "description", content: og.deskripsi },
    { property: "og:type", content: "website" },
    { property: "og:site_name", content: "Masjid Connect" },
    { property: "og:locale", content: "id_ID" },
    { property: "og:title", content: og.judul },
    { property: "og:description", content: og.deskripsi },
    { property: "og:image", content: gambar },
    { property: "og:image:type", content: "image/png" },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
    { property: "og:image:alt", content: og.judul },
    { name: "twitter:card", content: "summary_large_image" },
  ];
}
