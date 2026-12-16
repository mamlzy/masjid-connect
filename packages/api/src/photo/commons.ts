/**
 * Wikimedia Commons, the source of Archive Photos. Only metadata is fetched (title, size,
 * author, licence); the images are shown straight from Commons thumbnails.
 */

export interface CommonsFile {
  /** File title without the `File:` prefix, e.g. `Masjid Istiqlal.jpg`. */
  file: string;
  /** The file's description page on Commons (attribution link). */
  page: string;
  author: string | null;
  license: string | null;
  licenseUrl: string | null;
  width: number;
  height: number;
}

/** Looks up Commons references (`File:…` or `Category:…`). Faked in tests. */
export interface CommonsSource {
  file(reference: string): Promise<CommonsFile[]>;
}

const API = "https://commons.wikimedia.org/w/api.php";
/** Wikimedia User-Agent policy: a clear client name and a way to get in touch. */
const DEFAULT_USER_AGENT =
  "MasjidConnect/1.0 (https://github.com/mamlzy/masjid-connect; Archive Photos of Places)";
/** Files fetched per Category. */
const CATEGORY_LIMIT = 6;

/** Commons thumbnail URL for a given width (Special:FilePath redirects to the thumbnail). */
export function thumbnailCommons(file: string, width = 640): string {
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(
    file.replaceAll(" ", "_"),
  )}?width=${width}`;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** `Artist` from Commons is HTML: keep only the text. */
export function textFromHtml(html: string): string {
  return html
    .replaceAll(/<[^>]*>/g, "")
    .replaceAll(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (original, e: string) => {
      if (e.startsWith("#x") || e.startsWith("#X"))
        return String.fromCodePoint(parseInt(e.slice(2), 16));
      if (e.startsWith("#")) return String.fromCodePoint(Number(e.slice(1)));
      return ENTITIES[e.toLowerCase()] ?? original;
    })
    .replaceAll(/\s+/g, " ")
    .trim();
}

interface ApiPage {
  title?: string;
  missing?: boolean;
  imageinfo?: {
    width?: number;
    height?: number;
    mime?: string;
    descriptionurl?: string;
    extmetadata?: Record<string, { value?: unknown } | undefined>;
  }[];
}

/** Parses a `prop=imageinfo` response into a list of image files, in response order. */
export function parseCommonsResponse(json: unknown): CommonsFile[] {
  const pages = (json as { query?: { pages?: ApiPage[] } })?.query?.pages ?? [];
  const result: CommonsFile[] = [];
  for (const p of pages) {
    const info = p.imageinfo?.[0];
    if (p.missing || !p.title || !info?.descriptionurl) continue;
    if (!info.mime?.startsWith("image/") || !info.width || !info.height) continue;
    const meta = (key: string) => {
      const v = info.extmetadata?.[key]?.value;
      const text = typeof v === "string" ? textFromHtml(v) : "";
      return text || null;
    };
    result.push({
      file: p.title.replace(/^File:/, ""),
      page: info.descriptionurl,
      author: meta("Artist"),
      license: meta("LicenseShortName"),
      licenseUrl: meta("LicenseUrl"),
      width: info.width,
      height: info.height,
    });
  }
  return result;
}

/** Query parameters for one reference, or null if its form is not recognised. */
function parameter(reference: string): Record<string, string> | null {
  const ref = reference.trim();
  if (/^file:/i.test(ref)) return { titles: `File:${ref.slice(5).trim()}` };
  if (/^category:/i.test(ref)) {
    return {
      generator: "categorymembers",
      gcmtitle: `Category:${ref.slice(9).trim()}`,
      gcmtype: "file",
      gcmlimit: String(CATEGORY_LIMIT),
    };
  }
  return null;
}

/** CommonsSource over the Commons API (called from the server/CLI, not the browser). */
export function commonsHttp({
  fetch = globalThis.fetch,
  userAgent = DEFAULT_USER_AGENT,
}: { fetch?: typeof globalThis.fetch; userAgent?: string } = {}): CommonsSource {
  return {
    async file(reference) {
      const p = parameter(reference);
      if (!p) return [];
      const url = new URL(API);
      const q = {
        action: "query",
        format: "json",
        formatversion: "2",
        prop: "imageinfo",
        iiprop: "url|size|mime|extmetadata",
        iiextmetadatafilter: "Artist|LicenseShortName|LicenseUrl",
        ...p,
      };
      for (const [k, v] of Object.entries(q)) url.searchParams.set(k, v);
      const res = await fetch(url, { headers: { "user-agent": userAgent } });
      if (!res.ok) throw new Error(`Commons responded ${res.status} for ${reference}`);
      return parseCommonsResponse(await res.json());
    },
  };
}
