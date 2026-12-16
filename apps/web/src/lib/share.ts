import { dayName, type Day } from "@workspace/schedule";

import { API_URL } from "@/lib/orpc";
import { formatShortDate } from "@/lib/place";

export type ShareContent = { title: string; text: string; url: string };

/**
 * Bagikan lewat Web Share API (lembar bagikan HP). Bila tidak tersedia, buka WhatsApp
 * dengan teks dan link. Link-nya menampilkan gambar preview dari meta Open Graph.
 */
export async function share({ title, text, url }: ShareContent): Promise<void> {
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title, text, url });
      return;
    } catch (e) {
      // Ditutup pengguna: selesai. Gagal karena hal lain: pakai WhatsApp.
      if ((e as DOMException).name === "AbortError") return;
    }
  }
  window.open(linkWhatsApp(`${text}\n${url}`), "_blank", "noopener,noreferrer");
}

export function linkWhatsApp(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** URL absolut halaman di web ini (untuk dibagikan). */
export function pageUrl(path: string): string {
  return new URL(path, window.location.origin).toString();
}

/** "Kamis, 17 Des". */
export function occurrenceDate(occurrence: { day: Day; date: string }): string {
  return `${dayName(occurrence.day)}, ${formatShortDate(occurrence.date)}`;
}

type Og = { title: string; description: string; version: string };

/**
 * Meta Open Graph untuk `head()` sebuah route. Gambarnya dibuat API server
 * (`/og/<jenis>/<id>.png`); `?v=` berganti saat datanya berubah, jadi WhatsApp
 * mengambil gambar baru.
 */
export function metaOg(kind: "lecture" | "place", id: string, og: Og) {
  const image = `${API_URL}/og/${kind}/${id}.png?v=${og.version}`;
  return [
    { title: `${og.title} · Masjid Connect` },
    { name: "description", content: og.description },
    { property: "og:type", content: "website" },
    { property: "og:site_name", content: "Masjid Connect" },
    { property: "og:locale", content: "id_ID" },
    { property: "og:title", content: og.title },
    { property: "og:description", content: og.description },
    { property: "og:image", content: image },
    { property: "og:image:type", content: "image/png" },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
    { property: "og:image:alt", content: og.title },
    { name: "twitter:card", content: "summary_large_image" },
  ];
}
