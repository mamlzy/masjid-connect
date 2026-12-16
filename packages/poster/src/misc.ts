import type { Column } from "./read.ts";
import { END, START } from "./text.ts";

/** "KAJIAN RUTIN AHAD PAGI" → "Kajian Rutin Ahad Pagi"; text that is not all caps is left as is. */
function tidyCapitals(s: string): string {
  if (s !== s.toUpperCase()) return s;
  return s
    .toLowerCase()
    .replace(/(^|[\s(-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
}

const lines = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

const TITLE_PATTERN =
  /^(?:kajian|tabligh?|tablig|daurah|dauroh|majelis|majlis|ngaji|pengajian|kuliah|halaqah|tausiyah|tausiah)(?![\p{L}])/iu;
const LABEL_PATTERN = /^(judul|tema|kitab|materi|pembahasan)\s*:\s*(.{2,100})$/iu;
const QUOTE_PATTERN = /^"([^"]{3,100})"$/u;

/** Title and topic: from a labelled line ("Tema: …", confirmed) or a guessed line (unconfirmed). */
export function readTitleAndTopic(original: string): {
  title: Column<string> | null;
  topic: Column<string> | null;
} {
  let title: Column<string> | null = null;
  let topic: Column<string> | null = null;
  for (const line of lines(original)) {
    const label = LABEL_PATTERN.exec(line);
    if (label) {
      const value = tidyCapitals(label[2]!.trim());
      if (label[1]!.toLowerCase() === "judul") title = { value, confirmed: true };
      else topic ??= { value, confirmed: true };
      continue;
    }
    const quote = QUOTE_PATTERN.exec(line);
    if (quote) topic ??= { value: tidyCapitals(quote[1]!.trim()), confirmed: false };
    else if (!title && line.length <= 80 && TITLE_PATTERN.test(line)) {
      title = { value: tidyCapitals(line), confirmed: false };
    }
  }
  return { title, topic: topic };
}

export type PosterAudience = "women" | "men";

const AUDIENCE_PATTERN = new RegExp(
  `${START}khusus\\s+(?:(muslimah|akhwat|wanita|perempuan|ibu-ibu|ibu|putri)|(ikhwan|pria|laki-laki|bapak-bapak|bapak|putra))${END}`,
  "u",
);

/** Audience is only filled in when the poster says "khusus …"; otherwise it stays Umum (the form default). */
export function readAudience(t: string): Column<PosterAudience> | null {
  const m = AUDIENCE_PATTERN.exec(t);
  if (!m) return null;
  return { value: m[1] ? "women" : "men", confirmed: true };
}

const LINK_PATTERN =
  /(?:https?:\/\/\S+|(?<![\w.@/])(?:www\.)?(?:youtube\.com|youtu\.be|instagram\.com|facebook\.com|fb\.watch|tiktok\.com|zoom\.us)\/\S+)/iu;

/** Livestream link; OCR often gets a letter wrong, so it is always unconfirmed. */
export function readLivestreamUrl(original: string): Column<string> | null {
  const m = LINK_PATTERN.exec(original);
  if (!m) return null;
  const link = m[0].replace(/[).,;"]+$/u, "");
  return { value: /^https?:\/\//i.test(link) ? link : `https://${link}`, confirmed: false };
}
