import type { Column } from "./baca.ts";

/** Pemateri yang sudah ada, misalnya hasil `pemateri.cari`. Kolom lain ikut kembali utuh. */
export interface KnownSpeaker {
  id: string;
  name: string;
  honorific: string | null;
  alias: string[];
}

export type ReadSpeaker<P extends KnownSpeaker = KnownSpeaker> =
  | { kind: "existing"; speakers: P }
  /** Belum ada di daftar: usulkan sebagai Pemateri baru. `gelar` = gelar di depan nama. */
  | { kind: "new"; name: string; honorific: string };

/** Pola tanpa beda huruf besar/kecil, tanpa flag `i` (yang membuat `\p{Lu}` ikut huruf kecil). */
function lettersOnly(pattern: string): string {
  let result = "";
  let inClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i]!;
    if (c === "\\") {
      result += c + pattern[++i];
      continue;
    }
    if (c === "[") inClass = true;
    else if (c === "]") inClass = false;
    if (!/[a-z]/.test(c)) result += c;
    else result += inClass ? c + c.toUpperCase() : `[${c}${c.toUpperCase()}]`;
  }
  return result;
}

// Gelar di depan nama. Titik opsional kecuali "H." (Haji) agar tidak menangkap huruf lepas.
const LEADING_HONORIFICS = lettersOnly(
  String.raw`(?:al-?\s?)?(?:ustadzah|ustadz|ustazah|ustaz|ustadah|ustad|ustdz|ust)\.?|(?:asy-?\s?)?(?:syaikhah|syaikh|syeikh|syekh|syech)\.?|k\.?\s?h\.?|kyai|kiai|nyai|habib|buya|prof\.?|drs?\.?|h\.|hj\.?`,
);
// Gelar akademik dan doa di belakang nama: tanda nama sudah selesai.
const CLOSERS = lettersOnly(
  String.raw`lc|m\.?\s?a|m\.?\s?ag|m\.?\s?pd(?:\.?\s?i)?|s\.?\s?ag|s\.?\s?pd(?:\.?\s?i)?|s\.?\s?h(?:\.?\s?i)?|ph\.?\s?d|m\.?\s?si|m\.?\s?h(?:\.?\s?i)?|b\.?\s?a|m\.?\s?th|al-?hafi[zd]h?|haf[iy][zd]h?[ao]?h?(?:u|uma)?llah|rahimahullah`,
);
const CONNECTORS = lettersOnly(String.raw`bin|binti|ibnu|ibn|al|el|as|asy|ash|at|az|ad`);
const LABEL = lettersOnly(
  String.raw`pemateri|bersama|narasumber|nara\s?sumber|pembicara|penceramah|pengisi|oleh|bareng`,
);

const START_BOUNDARY = String.raw`(?<![\p{L}\p{N}'.])`;
const END_BOUNDARY = String.raw`(?![\p{L}\p{N}'])`;
const NAME_WORD = String.raw`(?:(?!(?:${CLOSERS})\.?${END_BOUNDARY})\p{Lu}[\p{L}'-]*|(?:${CONNECTORS})${END_BOUNDARY})`;
// Nama: 1–7 kata di satu baris, diawali huruf besar.
const NAMES = String.raw`(\p{Lu}[\p{L}'-]*(?: (?:${NAME_WORD}))*)`;
const HONORIFIC_CHAIN = String.raw`((?:(?:${LEADING_HONORIFICS})${END_BOUNDARY} ?)+)`;

const HONORIFIC_PATTERN = new RegExp(String.raw`${START_BOUNDARY}${HONORIFIC_CHAIN}${NAMES}`, "gu");
const LABELLED_PATTERN = new RegExp(
  String.raw`${START_BOUNDARY}(?:${LABEL})${END_BOUNDARY}[ \t]*:?[ \t]*(?:${HONORIFIC_CHAIN})?${NAMES}`,
  "gu",
);

interface Candidate {
  name: string;
  honorific: string;
  start: number;
  end: number;
}

const LOWERCASE = new RegExp(String.raw`^(?:${CONNECTORS})$`, "u");

/** "AHMAD BIN ABDUL" → "Ahmad bin Abdul". Satu kata kapital (alias seperti "UAH") dibiarkan. */
function tidyName(name: string): string {
  if (name !== name.toUpperCase() || !name.includes(" ")) return name;
  return name
    .split(" ")
    .map((k) =>
      LOWERCASE.test(k)
        ? k.toLowerCase()
        : k
            .toLowerCase()
            .replace(/(^|[-'])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()),
    )
    .join(" ");
}

const CAPITALIZED_HONORIFICS: Record<string, string> = { kh: "KH", hj: "Hj", h: "H" };

function tidyHonorific(honorific: string): string {
  return honorific
    .split(/\s+/)
    .filter(Boolean)
    .map((g) => {
      const letters = g.replace(/\W/g, "").toLowerCase();
      const point = g.endsWith(".") ? "." : "";
      if (CAPITALIZED_HONORIFICS[letters]) return CAPITALIZED_HONORIFICS[letters] + point;
      return g === g.toUpperCase() ? g[0] + g.slice(1).toLowerCase() : g;
    })
    .join(" ");
}

function findCandidates(text: string): Candidate[] {
  const result: Candidate[] = [];
  for (const pattern of [HONORIFIC_PATTERN, LABELLED_PATTERN]) {
    for (const m of text.matchAll(pattern)) {
      const name = m[2]!.replace(new RegExp(String.raw`(?: (?:${CONNECTORS}))+$`, "u"), "");
      const start = m.index + m[0].length - m[2]!.length;
      if (result.some((c) => start < c.end && c.start < start + name.length)) continue;
      result.push({
        name: tidyName(name),
        honorific: tidyHonorific(m[1] ?? ""),
        start,
        end: start + name.length,
      });
    }
  }
  return result.toSorted((a, b) => a.start - b.start);
}

/** Nama-nama di poster yang perlu dicari di daftar Pemateri sebelum `bacaPoster`. */
export function speakerCandidates(text: string): string[] {
  return [...new Set(findCandidates(text).map((c) => c.name))];
}

const DROP_PATTERN = new RegExp(
  String.raw`${START_BOUNDARY}(?:(?:${LEADING_HONORIFICS})|(?:${CLOSERS})\.?)${END_BOUNDARY}`,
  "giu",
);

/** Kunci pembanding: huruf kecil, tanpa gelar dan tanda baca. */
function key(s: string): string {
  return s
    .replace(DROP_PATTERN, " ")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function distance(a: string, b: string): number {
  let previousRow = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(
        previousRow[j]! + 1,
        row[j - 1]! + 1,
        previousRow[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previousRow = row;
  }
  return previousRow[b.length]!;
}

const SIMILAR = 0.85;

function nameAndAliases(p: KnownSpeaker): string[] {
  return [p.name, ...p.alias].map(key).filter(Boolean);
}

/** Semua kata `x` (minimal 3 huruf) ada di `y`: "firanda" ⊂ "firanda andirja". */
const partsOf = (x: string[], y: string[]) => x.every((k) => k.length >= 3 && y.includes(k));

/** Nama sebagian/lebih lengkap, atau salah baca OCR beberapa huruf. */
function similar(a: string, b: string): boolean {
  const ka = a.split(" ");
  const kb = b.split(" ");
  if (partsOf(ka, kb) || partsOf(kb, ka)) return true;
  return 1 - distance(a, b) / Math.max(a.length, b.length) >= SIMILAR;
}

const one = <T>(xs: T[]) => (new Set(xs).size === 1 ? xs[0]! : null);

interface Finding<P extends KnownSpeaker> {
  column: Column<ReadSpeaker<P>>;
  start: number;
}

/**
 * Pemateri di poster, urut sesuai kemunculan. Nama yang sama persis dengan nama/alias
 * Pemateri yang dikenal → `ada`, yakin; mirip → `ada`, kurang yakin; selebihnya → `baru`.
 */
export function readSpeakers<P extends KnownSpeaker>(
  text: string,
  known: readonly P[],
): Column<ReadSpeaker<P>>[] {
  // Nama dan alias yang tertulis utuh di poster, misal "UAH" atau "Teh Oki".
  const mention = known.flatMap((p) =>
    [p.name, ...p.alias].flatMap((s) => {
      const words = s.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
      if (words.join("").length < 3) return [];
      const pattern = new RegExp(
        `${START_BOUNDARY}${words.join(String.raw`[\s.'-]+`)}${END_BOUNDARY}`,
        "giu",
      );
      return [...text.matchAll(pattern)].map((m) => ({ p, start: m.index }));
    }),
  );

  const findings: Finding<P>[] = [];
  const candidates = findCandidates(text);
  for (const c of candidates) {
    const k = key(c.name);
    const exact = one(known.filter((p) => nameAndAliases(p).includes(k)));
    const inside = one(
      mention.filter((s) => s.start >= c.start && s.start < c.end).map((s) => s.p),
    );
    const similarMatch = one(known.filter((p) => nameAndAliases(p).some((n) => similar(k, n))));
    const p = exact ?? inside ?? similarMatch;
    findings.push({
      start: c.start,
      column: p
        ? { value: { kind: "existing", speakers: p }, confirmed: p === exact }
        : { value: { kind: "new", name: c.name, honorific: c.honorific }, confirmed: false },
    });
  }
  for (const s of mention) {
    if (candidates.some((c) => s.start >= c.start && s.start < c.end)) continue;
    findings.push({
      start: s.start,
      column: { value: { kind: "existing", speakers: s.p }, confirmed: true },
    });
  }

  const result = new Map<string, Column<ReadSpeaker<P>>>();
  for (const { column } of findings.toSorted((a, b) => a.start - b.start)) {
    const id =
      column.value.kind === "existing" ? column.value.speakers.id : `new:${key(column.value.name)}`;
    const old = result.get(id);
    if (!old) result.set(id, column);
    else if (column.confirmed) old.confirmed = true;
  }
  return [...result.values()];
}
