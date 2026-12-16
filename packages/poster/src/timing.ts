import type { PrayerName, LectureTiming } from "@workspace/schedule";

import type { Column } from "./read.ts";
import { END, START } from "./text.ts";

/** Prayer name spellings commonly found on posters (after `tidy`). */
const PRAYER_SPELLINGS: [PrayerName, string][] = [
  ["fajr", String.raw`s[hy]?ubuh|shubuh|fajr|fajar`],
  ["dhuhr", String.raw`dz?uh(?:u|ü)?r|zh?uhur|dhuhur|dhuhr|zuhur|lohor|luhur`],
  ["asr", String.raw`'?ash?a?r|'?ashr|asar`],
  ["maghrib", String.raw`magh?rib|maghreb`],
  ["isha", String.raw`'?isya'?k?|isyak|isha'?`],
];

const AFTER_PRAYER = String.raw`(?:ba'?d(?:h)?a|bakda|ba'?da'?|selepas|setelah|bakdal)`;
const PRAYER_WORDS = String.raw`(?:sholat|shalat|solat|salat)\s+`;

const AFTER_PRAYER_PATTERN = new RegExp(
  `${START}${AFTER_PRAYER}\\s+(?:${PRAYER_WORDS})?(?:${PRAYER_SPELLINGS.map(([, e]) => `(${e})`).join("|")}|(jum'?u?'?at))${END}`,
  "u",
);

/** "ba'da Maghrib" and its variants. Ba'da Jum'at is read as ba'da Dzuhur, unconfirmed. */
export function readAfterPrayer(text: string): Column<LectureTiming> | null {
  const m = AFTER_PRAYER_PATTERN.exec(text);
  if (!m) return null;
  const i = m.slice(1).findIndex(Boolean);
  if (i === PRAYER_SPELLINGS.length) {
    return { value: { kind: "after_prayer", prayer: "dhuhr" }, confirmed: false };
  }
  return { value: { kind: "after_prayer", prayer: PRAYER_SPELLINGS[i]![0] }, confirmed: true };
}

const TIME = String.raw`(\d{1,2})(?:[.:](\d{2}))?`;
const TIME_PATTERN = new RegExp(
  String.raw`(?:${START}(pukul|pkl\.?|jam|waktu)\s*:?\s*)?(?<![\d.:,])${TIME}(?!\d|[.:,]\d)` +
    String.raw`(?:\s*(pagi|siang|sore|malam)${END})?(?:\s*(wib|wita|wit)${END})?` +
    String.raw`(\s*(?:-|s\.?\s?\/?\s?d\.?|sampai|hingga)\s*\d{1,2}[.:]\d{2})?`,
  "gu",
);

const two = (n: number) => String(n).padStart(2, "0");

/** Hour to 24-hour time according to pagi/siang/sore/malam. */
function hour24(time: number, section: string | undefined): number {
  if (section === "siang" && time <= 5) return time + 12;
  if (section === "sore" && time < 12) return time + 12;
  if (section === "malam" && time >= 6 && time < 12) return time + 12;
  return time;
}

/** Start time: `19.30`, `19:30`, `pukul 7 malam`. For a range "16.00 - 17.30" the start is taken. */
export function readTime(text: string): Column<LectureTiming> | null {
  const findings: { time: string; confirmed: boolean }[] = [];
  for (const m of text.matchAll(TIME_PATTERN)) {
    const [, marker, j, mnt, section, zone, range] = m;
    // A number without any marker must have the form HH.MM.
    if (!marker && mnt === undefined) continue;
    const time = hour24(Number(j), section);
    const minutes = Number(mnt ?? 0);
    if (time > 23 || minutes > 59) continue;
    const marked = Boolean(marker || zone || range || section);
    // "pukul 8" without minutes and without pagi/malam could be 08:00 or 20:00.
    const ambiguous = mnt === undefined && !section && time < 12;
    findings.push({ time: `${two(time)}:${two(minutes)}`, confirmed: marked && !ambiguous });
  }
  const [first] = findings;
  if (!first) return null;
  const differs = new Set(findings.map((finding) => finding.time)).size > 1;
  return { value: { kind: "fixed", time: first.time }, confirmed: first.confirmed && !differs };
}

/** Lecture time: ba'da sholat when mentioned (a time next to it is treated as an estimate), or a clock time. */
export function readTiming(text: string): Column<LectureTiming> | null {
  const afterPrayer = readAfterPrayer(text);
  const time = readTime(text);
  if (afterPrayer) return time ? { ...afterPrayer, confirmed: false } : afterPrayer;
  return time;
}
