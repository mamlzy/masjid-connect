import type { Outputs } from "@/lib/orpc";

export type SpeakerProfile = Outputs["speaker"]["profile"];
export type SpeakerLecture = SpeakerProfile["lectures"][number];
export type SearchResult = Outputs["search"]["combined"];

/** "Ustadz Adi Hidayat": gelar ditulis lengkap, untuk judul profil. */
export function fullName(p: { honorific: string | null; name: string }): string {
  return p.honorific ? `${p.honorific} ${p.name}` : p.name;
}

const SITE_LABELS: [RegExp, string][] = [
  [/(^|\.)youtube\.com$|(^|\.)youtu\.be$/, "YouTube"],
  [/(^|\.)instagram\.com$/, "Instagram"],
  [/(^|\.)tiktok\.com$/, "TikTok"],
  [/(^|\.)facebook\.com$/, "Facebook"],
  [/(^|\.)(x|twitter)\.com$/, "X"],
  [/(^|\.)t\.me$/, "Telegram"],
];

/** Label singkat link resmi Pemateri: nama situs yang dikenal, atau host-nya. */
export function labelLink(url: string): string {
  let host: string;
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
  return SITE_LABELS.find(([pattern]) => pattern.test(host))?.[1] ?? host;
}
