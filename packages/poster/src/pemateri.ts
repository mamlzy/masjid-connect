import type { Kolom } from "./baca.ts";

/** Pemateri yang sudah ada, misalnya hasil `pemateri.cari`. Kolom lain ikut kembali utuh. */
export interface PemateriDikenal {
  id: string;
  nama: string;
  gelar: string | null;
  alias: string[];
}

export type PemateriTerbaca<P extends PemateriDikenal = PemateriDikenal> =
  | { jenis: "ada"; pemateri: P }
  /** Belum ada di daftar: usulkan sebagai Pemateri baru. `gelar` = gelar di depan nama. */
  | { jenis: "baru"; nama: string; gelar: string };

/** Pola tanpa beda huruf besar/kecil, tanpa flag `i` (yang membuat `\p{Lu}` ikut huruf kecil). */
function hurufBebas(pola: string): string {
  let hasil = "";
  let dalamKelas = false;
  for (let i = 0; i < pola.length; i++) {
    const c = pola[i]!;
    if (c === "\\") {
      hasil += c + pola[++i];
      continue;
    }
    if (c === "[") dalamKelas = true;
    else if (c === "]") dalamKelas = false;
    if (!/[a-z]/.test(c)) hasil += c;
    else hasil += dalamKelas ? c + c.toUpperCase() : `[${c}${c.toUpperCase()}]`;
  }
  return hasil;
}

// Gelar di depan nama. Titik opsional kecuali "H." (Haji) agar tidak menangkap huruf lepas.
const GELAR_DEPAN = hurufBebas(
  String.raw`(?:al-?\s?)?(?:ustadzah|ustadz|ustazah|ustaz|ustadah|ustad|ustdz|ust)\.?|(?:asy-?\s?)?(?:syaikhah|syaikh|syeikh|syekh|syech)\.?|k\.?\s?h\.?|kyai|kiai|nyai|habib|buya|prof\.?|drs?\.?|h\.|hj\.?`,
);
// Gelar akademik dan doa di belakang nama: tanda nama sudah selesai.
const PENUTUP = hurufBebas(
  String.raw`lc|m\.?\s?a|m\.?\s?ag|m\.?\s?pd(?:\.?\s?i)?|s\.?\s?ag|s\.?\s?pd(?:\.?\s?i)?|s\.?\s?h(?:\.?\s?i)?|ph\.?\s?d|m\.?\s?si|m\.?\s?h(?:\.?\s?i)?|b\.?\s?a|m\.?\s?th|al-?hafi[zd]h?|haf[iy][zd]h?[ao]?h?(?:u|uma)?llah|rahimahullah`,
);
const PENGHUBUNG = hurufBebas(String.raw`bin|binti|ibnu|ibn|al|el|as|asy|ash|at|az|ad`);
const LABEL = hurufBebas(
  String.raw`pemateri|bersama|narasumber|nara\s?sumber|pembicara|penceramah|pengisi|oleh|bareng`,
);

const BATAS_AWAL = String.raw`(?<![\p{L}\p{N}'.])`;
const BATAS_AKHIR = String.raw`(?![\p{L}\p{N}'])`;
const KATA_NAMA = String.raw`(?:(?!(?:${PENUTUP})\.?${BATAS_AKHIR})\p{Lu}[\p{L}'-]*|(?:${PENGHUBUNG})${BATAS_AKHIR})`;
// Nama: 1–7 kata di satu baris, diawali huruf besar.
const NAMA = String.raw`(\p{Lu}[\p{L}'-]*(?: (?:${KATA_NAMA}))*)`;
const GELAR_RANTAI = String.raw`((?:(?:${GELAR_DEPAN})${BATAS_AKHIR} ?)+)`;

const POLA_BERGELAR = new RegExp(String.raw`${BATAS_AWAL}${GELAR_RANTAI}${NAMA}`, "gu");
const POLA_BERLABEL = new RegExp(
  String.raw`${BATAS_AWAL}(?:${LABEL})${BATAS_AKHIR}[ \t]*:?[ \t]*(?:${GELAR_RANTAI})?${NAMA}`,
  "gu",
);

interface Calon {
  nama: string;
  gelar: string;
  mulai: number;
  akhir: number;
}

const HURUF_KECIL = new RegExp(String.raw`^(?:${PENGHUBUNG})$`, "u");

/** "AHMAD BIN ABDUL" → "Ahmad bin Abdul". Satu kata kapital (alias seperti "UAH") dibiarkan. */
function rapikanNama(nama: string): string {
  if (nama !== nama.toUpperCase() || !nama.includes(" ")) return nama;
  return nama
    .split(" ")
    .map((k) =>
      HURUF_KECIL.test(k)
        ? k.toLowerCase()
        : k
            .toLowerCase()
            .replace(/(^|[-'])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()),
    )
    .join(" ");
}

const GELAR_KAPITAL: Record<string, string> = { kh: "KH", hj: "Hj", h: "H" };

function rapikanGelar(gelar: string): string {
  return gelar
    .split(/\s+/)
    .filter(Boolean)
    .map((g) => {
      const huruf = g.replace(/\W/g, "").toLowerCase();
      const titik = g.endsWith(".") ? "." : "";
      if (GELAR_KAPITAL[huruf]) return GELAR_KAPITAL[huruf] + titik;
      return g === g.toUpperCase() ? g[0] + g.slice(1).toLowerCase() : g;
    })
    .join(" ");
}

function cariCalon(teks: string): Calon[] {
  const hasil: Calon[] = [];
  for (const pola of [POLA_BERGELAR, POLA_BERLABEL]) {
    for (const m of teks.matchAll(pola)) {
      const nama = m[2]!.replace(new RegExp(String.raw`(?: (?:${PENGHUBUNG}))+$`, "u"), "");
      const mulai = m.index + m[0].length - m[2]!.length;
      if (hasil.some((c) => mulai < c.akhir && c.mulai < mulai + nama.length)) continue;
      hasil.push({
        nama: rapikanNama(nama),
        gelar: rapikanGelar(m[1] ?? ""),
        mulai,
        akhir: mulai + nama.length,
      });
    }
  }
  return hasil.toSorted((a, b) => a.mulai - b.mulai);
}

/** Nama-nama di poster yang perlu dicari di daftar Pemateri sebelum `bacaPoster`. */
export function calonPemateri(teks: string): string[] {
  return [...new Set(cariCalon(teks).map((c) => c.nama))];
}

const POLA_BUANG = new RegExp(
  String.raw`${BATAS_AWAL}(?:(?:${GELAR_DEPAN})|(?:${PENUTUP})\.?)${BATAS_AKHIR}`,
  "giu",
);

/** Kunci pembanding: huruf kecil, tanpa gelar dan tanda baca. */
function kunci(s: string): string {
  return s
    .replace(POLA_BUANG, " ")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function jarak(a: string, b: string): number {
  let baris = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const baru = [i];
    for (let j = 1; j <= b.length; j++) {
      baru[j] = Math.min(
        baris[j]! + 1,
        baru[j - 1]! + 1,
        baris[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    baris = baru;
  }
  return baris[b.length]!;
}

const MIRIP = 0.85;

function namaDanAlias(p: PemateriDikenal): string[] {
  return [p.nama, ...p.alias].map(kunci).filter(Boolean);
}

/** Semua kata `x` (minimal 3 huruf) ada di `y`: "firanda" ⊂ "firanda andirja". */
const bagianDari = (x: string[], y: string[]) => x.every((k) => k.length >= 3 && y.includes(k));

/** Nama sebagian/lebih lengkap, atau salah baca OCR beberapa huruf. */
function mirip(a: string, b: string): boolean {
  const ka = a.split(" ");
  const kb = b.split(" ");
  if (bagianDari(ka, kb) || bagianDari(kb, ka)) return true;
  return 1 - jarak(a, b) / Math.max(a.length, b.length) >= MIRIP;
}

const satu = <T>(xs: T[]) => (new Set(xs).size === 1 ? xs[0]! : null);

interface Temuan<P extends PemateriDikenal> {
  kolom: Kolom<PemateriTerbaca<P>>;
  mulai: number;
}

/**
 * Pemateri di poster, urut sesuai kemunculan. Nama yang sama persis dengan nama/alias
 * Pemateri yang dikenal → `ada`, yakin; mirip → `ada`, kurang yakin; selebihnya → `baru`.
 */
export function bacaPemateri<P extends PemateriDikenal>(
  teks: string,
  dikenal: readonly P[],
): Kolom<PemateriTerbaca<P>>[] {
  // Nama dan alias yang tertulis utuh di poster, misal "UAH" atau "Teh Oki".
  const sebutan = dikenal.flatMap((p) =>
    [p.nama, ...p.alias].flatMap((s) => {
      const kata = s.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
      if (kata.join("").length < 3) return [];
      const pola = new RegExp(
        `${BATAS_AWAL}${kata.join(String.raw`[\s.'-]+`)}${BATAS_AKHIR}`,
        "giu",
      );
      return [...teks.matchAll(pola)].map((m) => ({ p, mulai: m.index }));
    }),
  );

  const temuan: Temuan<P>[] = [];
  const calon = cariCalon(teks);
  for (const c of calon) {
    const k = kunci(c.nama);
    const persis = satu(dikenal.filter((p) => namaDanAlias(p).includes(k)));
    const didalam = satu(
      sebutan.filter((s) => s.mulai >= c.mulai && s.mulai < c.akhir).map((s) => s.p),
    );
    const serupa = satu(dikenal.filter((p) => namaDanAlias(p).some((n) => mirip(k, n))));
    const p = persis ?? didalam ?? serupa;
    temuan.push({
      mulai: c.mulai,
      kolom: p
        ? { nilai: { jenis: "ada", pemateri: p }, yakin: p === persis }
        : { nilai: { jenis: "baru", nama: c.nama, gelar: c.gelar }, yakin: false },
    });
  }
  for (const s of sebutan) {
    if (calon.some((c) => s.mulai >= c.mulai && s.mulai < c.akhir)) continue;
    temuan.push({ mulai: s.mulai, kolom: { nilai: { jenis: "ada", pemateri: s.p }, yakin: true } });
  }

  const hasil = new Map<string, Kolom<PemateriTerbaca<P>>>();
  for (const { kolom } of temuan.toSorted((a, b) => a.mulai - b.mulai)) {
    const id =
      kolom.nilai.jenis === "ada" ? kolom.nilai.pemateri.id : `baru:${kunci(kolom.nilai.nama)}`;
    const lama = hasil.get(id);
    if (!lama) hasil.set(id, kolom);
    else if (kolom.yakin) lama.yakin = true;
  }
  return [...hasil.values()];
}
