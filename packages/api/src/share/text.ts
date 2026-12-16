import { PRAYER_LABEL } from "@workspace/db/label";
import {
  DAYS,
  dayName,
  formatDate,
  joinList,
  type Day,
  type Pattern,
  type LectureTiming,
  type TimeZone,
} from "@workspace/schedule";

/** Text for the preview card and Open Graph meta. All stable: nothing depends on today. */

const SHORT_HONORIFICS: Record<string, string> = { Ustadz: "Ust.", Ustadzah: "Ustdzh." };

/** "Ust. Ahmad Fauzan", same as on the web (`speakerName` in apps/web/src/lib/place.ts). */
export function speakerName(speaker: { honorific: string | null; name: string }): string {
  if (!speaker.honorific) return speaker.name;
  return `${SHORT_HONORIFICS[speaker.honorific] ?? speaker.honorific} ${speaker.name}`;
}

const sortDays = (days: Day[]) => DAYS.filter((day) => days.includes(day));

/**
 * A Lecture's schedule on one line: "Setiap Senin & Kamis · 19:30 WITA",
 * "Jumat pekan ke-1 & ke-3 · Ba'da Maghrib", "Sabtu, 20 Desember 2026 · 09:00 WIB".
 */
export function scheduleText(pattern: Pattern, timing: LectureTiming, zone: TimeZone): string {
  const time =
    timing.kind === "fixed" ? `${timing.time} ${zone}` : `Ba'da ${PRAYER_LABEL[timing.prayer]}`;
  switch (pattern.kind) {
    case "weekly":
      return `Setiap ${joinList(sortDays(pattern.days).map(dayName))} · ${time}`;
    case "monthly": {
      const week = [...new Set(pattern.weeksOfMonth)]
        .toSorted((a, b) => a - b)
        .map((n) => `ke-${n}`);
      return `${dayName(pattern.day)} pekan ${joinList(week)} · ${time}`;
    }
    case "one_off":
      return `${formatDate(pattern.date)} · ${time}`;
  }
}
