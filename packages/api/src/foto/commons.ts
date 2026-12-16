/**
 * Wikimedia Commons, sumber Foto Arsip. Hanya metadata yang diambil (judul, ukuran,
 * pembuat, lisensi); gambarnya ditampilkan langsung dari thumbnail Commons.
 */

export interface CommonsFile {
  /** Judul berkas tanpa awalan `File:`, misal `Masjid Istiqlal.jpg`. */
  file: string;
  /** Halaman deskripsi berkas di Commons (tautan atribusi). */
  page: string;
  author: string | null;
  license: string | null;
  licenseUrl: string | null;
  width: number;
  height: number;
}

/** Penelusur referensi Commons (`File:…` atau `Category:…`). Dipalsukan di test. */
export interface CommonsSource {
  file(reference: string): Promise<CommonsFile[]>;
}

const API = "https://commons.wikimedia.org/w/api.php";
/** Kebijakan User-Agent Wikimedia: nama klien yang jelas dan cara menghubungi. */
const DEFAULT_USER_AGENT =
  "MasjidConnect/1.0 (https://github.com/mamlzy/masjid-connect; Foto Arsip Tempat)";
/** Berkas per Category yang diambil. */
const CATEGORY_LIMIT = 6;

/** URL thumbnail Commons untuk lebar tertentu (Special:FilePath mengalihkan ke thumbnail). */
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

/** `Artist` dari Commons berupa HTML: ambil teksnya saja. */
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

/** Urai jawaban `prop=imageinfo` menjadi daftar berkas gambar, sesuai urutan jawaban. */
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

/** Parameter pencarian untuk satu referensi, atau null bila bentuknya tidak dikenal. */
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

/** SumberCommons lewat API Commons (dipanggil dari server/CLI, tidak dari browser). */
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
      if (!res.ok) throw new Error(`Commons menjawab ${res.status} untuk ${reference}`);
      return parseCommonsResponse(await res.json());
    },
  };
}
