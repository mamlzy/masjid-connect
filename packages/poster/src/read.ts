import type { Pattern, DateOption, LectureTiming } from "@workspace/schedule";

import { readAudience, readTitleAndTopic, readLivestreamUrl, type PosterAudience } from "./misc.ts";
import { readPattern } from "./pattern.ts";
import { readSpeakers, type KnownSpeaker, type ReadSpeaker } from "./speakers.ts";
import { tidy } from "./text.ts";
import { readTiming } from "./timing.ts";

/** One read field. `confirmed: false` = flag it in the form so the User checks it. */
export interface Column<T> {
  value: T;
  confirmed: boolean;
}

export interface ReadOptions<P extends KnownSpeaker> {
  /** Today's date (Place local), to complete poster dates that have no year. */
  today: DateOption;
  /** Speakers the poster may mention, e.g. the result of `speaker.search` on `speakerCandidates`. */
  speakers?: readonly P[];
}

export interface PosterResult<P extends KnownSpeaker = KnownSpeaker> {
  title: Column<string> | null;
  pattern: Column<Pattern> | null;
  timing: Column<LectureTiming> | null;
  speakers: Column<ReadSpeaker<P>>[];
  topic: Column<string> | null;
  /** Only when the poster says "khusus …"; otherwise leave it Umum. */
  audience: Column<PosterAudience> | null;
  livestreamUrl: Column<string> | null;
}

/**
 * Poster text reader (seam 3): raw OCR text → a partially filled Proposed Lecture form.
 * Pure function. Fields that cannot be read are `null` (or `[]`), never guessed;
 * fields that are read but doubtful get `confirmed: false`. The User always reviews before submitting.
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
