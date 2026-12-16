import type { Outputs } from "@/lib/orpc";

export type SpeakerProfile = Outputs["speaker"]["profile"];
export type SpeakerLecture = SpeakerProfile["lectures"][number];
export type SearchResult = Outputs["search"]["combined"];

/** "Ustadz Adi Hidayat": the honorific in full, for the profile heading. */
export function fullName(speaker: { honorific: string | null; name: string }): string {
  return speaker.honorific ? `${speaker.honorific} ${speaker.name}` : speaker.name;
}

const SITE_LABELS: [RegExp, string][] = [
  [/(^|\.)youtube\.com$|(^|\.)youtu\.be$/, "YouTube"],
  [/(^|\.)instagram\.com$/, "Instagram"],
  [/(^|\.)tiktok\.com$/, "TikTok"],
  [/(^|\.)facebook\.com$/, "Facebook"],
  [/(^|\.)(x|twitter)\.com$/, "X"],
  [/(^|\.)t\.me$/, "Telegram"],
];

/** Short label for a Speaker's official link: a known site name, or its host. */
export function labelLink(url: string): string {
  let host: string;
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
  return SITE_LABELS.find(([pattern]) => pattern.test(host))?.[1] ?? host;
}
