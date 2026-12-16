import type { PosterResult } from "@workspace/poster";

import type { LectureFields, SpeakerField } from "@/lib/lecture-proposal";
import type { Outputs } from "@/lib/orpc";

/** Speakers known to the poster reader: `speaker.search` results. */
export type SpeakerSearch = Outputs["speaker"]["search"][number];

/** Form parts that can be filled from a poster and marked "Periksa" when uncertain. */
export type PosterColumn =
  | "title"
  | "pattern"
  | "timing"
  | "speakers"
  | "topic"
  | "audience"
  | "livestreamUrl";

/** The poster column that changes along when the User edits this form field. */
export const POSTER_COLUMN_FROM_FIELD: Partial<Record<keyof LectureFields, PosterColumn>> = {
  title: "title",
  patternKind: "pattern",
  weeklyDays: "pattern",
  monthlyDay: "pattern",
  weeksOfMonth: "pattern",
  date: "pattern",
  timingKind: "timing",
  time: "timing",
  prayer: "timing",
  speakers: "speakers",
  topic: "topic",
  audience: "audience",
  livestreamUrl: "livestreamUrl",
};

let keyCounter = 0;

/**
 * Overwrites the fields with the columns read from the poster. Unread columns are left alone.
 * `uncertain` = columns to mark "Periksa"; `filled` = columns that were filled.
 */
export function fillFromPoster(
  fields: LectureFields,
  result: PosterResult<SpeakerSearch>,
): { fields: LectureFields; filled: PosterColumn[]; uncertain: PosterColumn[] } {
  const next = { ...fields };
  const filled: PosterColumn[] = [];
  const uncertain: PosterColumn[] = [];
  const record = (column: PosterColumn, confirmed: boolean) => {
    filled.push(column);
    if (!confirmed) uncertain.push(column);
  };

  if (result.title) {
    next.title = result.title.value;
    record("title", result.title.confirmed);
  }
  if (result.pattern) {
    const pattern = result.pattern.value;
    next.patternKind = pattern.kind;
    if (pattern.kind === "weekly") next.weeklyDays = pattern.days;
    if (pattern.kind === "monthly") {
      next.monthlyDay = pattern.day;
      next.weeksOfMonth = pattern.weeksOfMonth;
    }
    if (pattern.kind === "one_off") next.date = pattern.date;
    record("pattern", result.pattern.confirmed);
  }
  if (result.timing) {
    const timing = result.timing.value;
    next.timingKind = timing.kind;
    if (timing.kind === "fixed") next.time = timing.time;
    else next.prayer = timing.prayer;
    record("timing", result.timing.confirmed);
  }
  if (result.speakers.length) {
    next.speakers = result.speakers.map(({ value }): SpeakerField => {
      if (value.kind === "existing") {
        const { id, name, honorific, gender } = value.speakers;
        return { kind: "existing", id, name, honorific, gender };
      }
      keyCounter += 1;
      return {
        kind: "new",
        key: `poster-${keyCounter}`,
        name: value.name,
        honorific: value.honorific,
        alias: "",
        gender: null,
      };
    });
    record(
      "speakers",
      result.speakers.every((speaker) => speaker.confirmed),
    );
  }
  if (result.topic) {
    next.topic = result.topic.value;
    record("topic", result.topic.confirmed);
  }
  if (result.audience) {
    next.audience = result.audience.value;
    record("audience", result.audience.confirmed);
  }
  if (result.livestreamUrl) {
    next.livestreamUrl = result.livestreamUrl.value;
    record("livestreamUrl", result.livestreamUrl.confirmed);
  }
  return { fields: next, filled, uncertain };
}

const MAX_SIDE = 2000;

/** Poster photo shrunk (≤ 2000 px) and made grayscale so OCR is faster. */
async function prepareImage(file: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.filter = "grayscale(1)";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

export interface OcrProgress {
  stage: "loading" | "reading";
  /** 0–1. */
  progress: number;
}

/**
 * Poster OCR entirely in the browser (tesseract.js, Indonesian). The library and its language
 * files load only when called, so they stay out of the initial bundle and off the server.
 */
export async function ocrPoster(file: Blob, onProgress: (p: OcrProgress) => void): Promise<string> {
  onProgress({ stage: "loading", progress: 0 });
  const [image, { createWorker }] = await Promise.all([prepareImage(file), import("tesseract.js")]);
  const worker = await createWorker("ind", undefined, {
    logger: (m: { status: string; progress: number }) =>
      onProgress({
        stage: m.status === "recognizing text" ? "reading" : "loading",
        progress: m.progress,
      }),
  });
  try {
    const { data } = await worker.recognize(image);
    return data.text;
  } finally {
    await worker.terminate();
  }
}
