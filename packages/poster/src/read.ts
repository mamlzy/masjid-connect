import type { Pattern, DateOption, LectureTiming } from "@workspace/schedule";

import { readAudience, readTitleAndTopic, readLivestreamUrl, type PosterAudience } from "./misc.ts";
import { readPattern } from "./pattern.ts";
import { readSpeakers, type KnownSpeaker, type ReadSpeaker } from "./speakers.ts";
import { tidy } from "./text.ts";
import { readTiming } from "./timing.ts";

/** Satu kolom hasil bacaan. `yakin: false` = tandai di form agar Pengguna memeriksanya. */
export interface Column<T> {
  value: T;
  confirmed: boolean;
}

export interface ReadOptions<P extends KnownSpeaker> {
  /** Tanggal hari ini (lokal Tempat), untuk melengkapi tanggal poster yang tanpa tahun. */
  today: DateOption;
  /** Pemateri yang mungkin disebut di poster, misalnya hasil `pemateri.cari` atas `calonPemateri`. */
  speakers?: readonly P[];
}

export interface PosterResult<P extends KnownSpeaker = KnownSpeaker> {
  title: Column<string> | null;
  pattern: Column<Pattern> | null;
  timing: Column<LectureTiming> | null;
  speakers: Column<ReadSpeaker<P>>[];
  topic: Column<string> | null;
  /** Hanya bila poster menulis "khusus …"; selain itu biarkan Umum. */
  audience: Column<PosterAudience> | null;
  livestreamUrl: Column<string> | null;
}

/**
 * Pembaca teks poster (seam 3): teks mentah hasil OCR → isian form Usulan Kajian parsial.
 * Fungsi murni. Kolom yang tidak terbaca bernilai `null` (atau `[]`), tidak pernah ditebak;
 * kolom yang terbaca tapi meragukan ber-`yakin: false`. Pengguna selalu meninjau sebelum kirim.
 */
export function readPoster<P extends KnownSpeaker>(
  text: string,
  options: ReadOptions<P>,
): PosterResult<P> {
  const original = tidy(text);
  const t = original.toLowerCase();
  const { title, topic: theme } = readTitleAndTopic(original);
  return {
    title,
    pattern: readPattern(t, options.today),
    timing: readTiming(t),
    speakers: readSpeakers(original, options.speakers ?? []),
    topic: theme,
    audience: readAudience(t),
    livestreamUrl: readLivestreamUrl(original),
  };
}
