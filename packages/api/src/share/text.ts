import { PRAYER_LABEL } from "@workspace/db/label";
import {
  dayOf,
  DAYS,
  dayName,
  type Day,
  type Pattern,
  type DateOption,
  type LectureTiming,
  type TimeZone,
} from "@workspace/schedule";

/** Teks untuk kartu preview dan meta Open Graph. Semua stabil: tidak bergantung hari ini. */

const MONTH_NAMES = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const SHORT_HONORIFICS: Record<string, string> = { Ustadz: "Ust.", Ustadzah: "Ustdzh." };

/** "Ust. Ahmad Fauzan", sama seperti di web (`namaPemateri` di apps/web/src/lib/tempat.ts). */
export function speakerName(p: { honorific: string | null; name: string }): string {
  if (!p.honorific) return p.name;
  return `${SHORT_HONORIFICS[p.honorific] ?? p.honorific} ${p.name}`;
}

/** "a", "a & b", "a, b & c". */
function merge(list: string[]): string {
  if (list.length <= 1) return list.join("");
  return `${list.slice(0, -1).join(", ")} & ${list.at(-1)}`;
}

const sortDays = (days: Day[]) => DAYS.filter((h) => days.includes(h));

/** "Sabtu, 20 Desember 2026". */
export function formatLongDate(date: DateOption): string {
  const [y, m, d] = date.split("-").map(Number);
  return `${dayName(dayOf(date))}, ${d} ${MONTH_NAMES[m! - 1]} ${y}`;
}

/**
 * Jadwal sebuah Kajian dalam satu baris: "Setiap Senin & Kamis · 19:30 WITA",
 * "Jumat pekan ke-1 & ke-3 · Ba'da Maghrib", "Sabtu, 20 Desember 2026 · 09:00 WIB".
 */
export function scheduleText(pattern: Pattern, timing: LectureTiming, zone: TimeZone): string {
  const time =
    timing.kind === "fixed" ? `${timing.time} ${zone}` : `Ba'da ${PRAYER_LABEL[timing.prayer]}`;
  switch (pattern.kind) {
    case "weekly":
      return `Setiap ${merge(sortDays(pattern.days).map(dayName))} · ${time}`;
    case "monthly": {
      const week = [...new Set(pattern.weeksOfMonth)]
        .toSorted((a, b) => a - b)
        .map((n) => `ke-${n}`);
      return `${dayName(pattern.day)} pekan ${merge(week)} · ${time}`;
    }
    case "one_off":
      return `${formatLongDate(pattern.date)} · ${time}`;
  }
}
