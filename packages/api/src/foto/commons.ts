/**
 * Wikimedia Commons, sumber Foto Arsip. Hanya metadata yang diambil (judul, ukuran,
 * pembuat, lisensi); gambarnya ditampilkan langsung dari thumbnail Commons.
 */

export interface BerkasCommons {
  /** Judul berkas tanpa awalan `File:`, misal `Masjid Istiqlal.jpg`. */
  berkas: string;
  /** Halaman deskripsi berkas di Commons (tautan atribusi). */
  halaman: string;
  pembuat: string | null;
  lisensi: string | null;
  lisensiUrl: string | null;
  lebar: number;
  tinggi: number;
}

/** Penelusur referensi Commons (`File:…` atau `Category:…`). Dipalsukan di test. */
export interface SumberCommons {
  berkas(referensi: string): Promise<BerkasCommons[]>;
}

const API = "https://commons.wikimedia.org/w/api.php";
/** Kebijakan User-Agent Wikimedia: nama klien yang jelas dan cara menghubungi. */
const USER_AGENT_BAWAAN =
  "MasjidConnect/1.0 (https://github.com/mamlzy/masjid-connect; Foto Arsip Tempat)";
/** Berkas per Category yang diambil. */
const BATAS_KATEGORI = 6;

/** URL thumbnail Commons untuk lebar tertentu (Special:FilePath mengalihkan ke thumbnail). */
export function thumbnailCommons(berkas: string, lebar = 640): string {
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(
    berkas.replaceAll(" ", "_"),
  )}?width=${lebar}`;
}

const ENTITAS: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** `Artist` dari Commons berupa HTML: ambil teksnya saja. */
export function teksDariHtml(html: string): string {
  return html
    .replaceAll(/<[^>]*>/g, "")
    .replaceAll(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (asli, e: string) => {
      if (e.startsWith("#x") || e.startsWith("#X"))
        return String.fromCodePoint(parseInt(e.slice(2), 16));
      if (e.startsWith("#")) return String.fromCodePoint(Number(e.slice(1)));
      return ENTITAS[e.toLowerCase()] ?? asli;
    })
    .replaceAll(/\s+/g, " ")
    .trim();
}

interface HalamanApi {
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
export function uraiJawabanCommons(json: unknown): BerkasCommons[] {
  const pages = (json as { query?: { pages?: HalamanApi[] } })?.query?.pages ?? [];
  const hasil: BerkasCommons[] = [];
  for (const p of pages) {
    const info = p.imageinfo?.[0];
    if (p.missing || !p.title || !info?.descriptionurl) continue;
    if (!info.mime?.startsWith("image/") || !info.width || !info.height) continue;
    const meta = (kunci: string) => {
      const v = info.extmetadata?.[kunci]?.value;
      const teks = typeof v === "string" ? teksDariHtml(v) : "";
      return teks || null;
    };
    hasil.push({
      berkas: p.title.replace(/^File:/, ""),
      halaman: info.descriptionurl,
      pembuat: meta("Artist"),
      lisensi: meta("LicenseShortName"),
      lisensiUrl: meta("LicenseUrl"),
      lebar: info.width,
      tinggi: info.height,
    });
  }
  return hasil;
}

/** Parameter pencarian untuk satu referensi, atau null bila bentuknya tidak dikenal. */
function parameter(referensi: string): Record<string, string> | null {
  const ref = referensi.trim();
  if (/^file:/i.test(ref)) return { titles: `File:${ref.slice(5).trim()}` };
  if (/^category:/i.test(ref)) {
    return {
      generator: "categorymembers",
      gcmtitle: `Category:${ref.slice(9).trim()}`,
      gcmtype: "file",
      gcmlimit: String(BATAS_KATEGORI),
    };
  }
  return null;
}

/** SumberCommons lewat API Commons (dipanggil dari server/CLI, tidak dari browser). */
export function commonsHttp({
  fetch = globalThis.fetch,
  userAgent = USER_AGENT_BAWAAN,
}: { fetch?: typeof globalThis.fetch; userAgent?: string } = {}): SumberCommons {
  return {
    async berkas(referensi) {
      const p = parameter(referensi);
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
      if (!res.ok) throw new Error(`Commons menjawab ${res.status} untuk ${referensi}`);
      return uraiJawabanCommons(await res.json());
    },
  };
}
