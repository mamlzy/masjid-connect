import { dayName, type Day } from "@workspace/schedule";

import { API_URL } from "@/lib/orpc";
import { formatShortDate } from "@/lib/place";

export type ShareContent = { title: string; text: string; url: string };

/**
 * Share through the Web Share API (the phone's share sheet). When unavailable, open WhatsApp
 * with the text and link. The link shows a preview image from the Open Graph meta.
 */
export async function share({ title, text, url }: ShareContent): Promise<void> {
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title, text, url });
      return;
    } catch (e) {
      // Closed by the user: done. Failed for another reason: use WhatsApp.
      if ((e as DOMException).name === "AbortError") return;
    }
  }
  window.open(linkWhatsApp(`${text}\n${url}`), "_blank", "noopener,noreferrer");
}

export function linkWhatsApp(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** Absolute URL of a page on this site (for sharing). */
export function pageUrl(path: string): string {
  return new URL(path, window.location.origin).toString();
}

/** "Kamis, 17 Des". */
export function occurrenceDate(occurrence: { day: Day; date: string }): string {
  return `${dayName(occurrence.day)}, ${formatShortDate(occurrence.date)}`;
}

type Og = { title: string; description: string; version: string };

/**
 * Open Graph meta for a route's `head()`. The image is made by the API server
 * (`/og/<kind>/<id>.png`); `?v=` changes when the data changes, so WhatsApp
 * fetches a new image.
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
