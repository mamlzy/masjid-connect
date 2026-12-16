import { DAYS, dayOf, type Day, type Pattern, type DateOption } from "@workspace/schedule";

import type { Column } from "./read.ts";
import { END, START } from "./text.ts";

// "minggu" also means week ("minggu ke-2", "minggu ini"); then it is not a day name.
const NOT_A_DAY = String.raw`(?!\s*(?:ke|ini|depan|lalu|pertama|kedua|ketiga|keempat|kelima|terakhir)${END})`;

const DAY_SPELLINGS: [Day, string][] = [
  ["monday", "senin|senen"],
  ["tuesday", "selasa"],
  ["wednesday", "rabu"],
  ["thursday", "kamis"],
  ["friday", String.raw`jum'?u?'?at|jum'?ah|jumu'?ah`],
  ["saturday", "sabtu"],
  ["sunday", String.raw`ahad|minggu${NOT_A_DAY}`],
];

// A street name ("Jl. Senin Raya") is not a Lecture day.
const DAY_PATTERN = new RegExp(
  String.raw`${START}(?<!(?:jl|jln|jalan|gg|gang)\.?\s+)(malam\s+)?(?:hari\s+)?` +
    `(?:${DAY_SPELLINGS.map(([, e]) => `(${e})`).join("|")})${END}`,
  "gu",
);

interface MentionedDays {
  day: Day;
  /** "malam Jum'at" = Thursday night: `day` is already shifted to the previous day. */
  night: boolean;
  start: number;
  end: number;
}

function mentionedDays(text: string): MentionedDays[] {
  return [...text.matchAll(DAY_PATTERN)].map((m) => {
    const i = m.slice(2).findIndex(Boolean);
    const night = Boolean(m[1]);
    const day = DAY_SPELLINGS[i]![0];
    return {
      day: night ? DAYS[(DAYS.indexOf(day) + 6) % 7]! : day,
      night,
      start: m.index,
      end: m.index + m[0].length,
    };
  });
}

const sortDays = (days: Day[]) => DAYS.filter((h) => days.includes(h));

const WEEK_NUMBER: Record<string, number | null> = {
  pertama: 1,
  kesatu: 1,
  satu: 1,
  kedua: 2,
  dua: 2,
  ketiga: 3,
  tiga: 3,
  keempat: 4,
  empat: 4,
  kelima: 5,
  lima: 5,
  terakhir: null,
};
const NUMBER = String.raw`(?:[1-5]|${Object.keys(WEEK_NUMBER).join("|")})${END}`;
const NTH = String.raw`ke\s*-?\s*`;
// "pekan ke-2", "pekan pertama & ketiga", "ke-2 dan ke-4", "minggu ke 1"; right after a day name.
const WEEK_PATTERN = new RegExp(
  String.raw`^\s*,?\s*(?:(?:pekan|minggu)\s+(?:${NTH})?|${NTH})${NUMBER}` +
    String.raw`(?:\s*(?:,|&|dan|\+)\s*(?:${NTH})?${NUMBER})*`,
  "u",
);

function weekAfter(text: string, from: number): (number | null)[] | null {
  const m = WEEK_PATTERN.exec(text.slice(from));
  if (!m) return null;
  return [...m[0].matchAll(new RegExp(NUMBER, "gu"))].map(([n]) =>
    /\d/.test(n) ? Number(n) : WEEK_NUMBER[n]!,
  );
}

const MONTHS: [number, string][] = [
  [1, "januari|jan"],
  [2, "februari|pebruari|feb|peb"],
  [3, "maret|mar"],
  [4, "april|apr"],
  [5, "mei"],
  [6, "juni|jun"],
  [7, "juli|jul"],
  [8, "agustus|agu|agt|ags|aug"],
  [9, "september|sept|sep"],
  [10, "oktober|okt|oct"],
  [11, "november|nopember|nov|nop"],
  [12, "desember|des|dec"],
];

const NAMED_DATE_PATTERN = new RegExp(
  String.raw`${START}(\d{1,2})\s*-?\s*(?:${MONTHS.map(([, e]) => `(${e})`).join("|")})\.?${END}(?:\s*,?\s*(\d{4})${END})?`,
  "gu",
);
const NUMERIC_DATE_PATTERN = /(?<![\d.:/-])(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})(?!\d)/gu;

const two = (n: number) => String(n).padStart(2, "0");

function validDate(t: number, b: number, th: number): DateOption | null {
  const d = new Date(Date.UTC(th, b - 1, t));
  if (d.getUTCFullYear() !== th || d.getUTCMonth() !== b - 1 || d.getUTCDate() !== t) return null;
  return `${th}-${two(b)}-${two(t)}`;
}

interface MentionedDate {
  date: DateOption;
  start: number;
}

/** Gregorian dates on the poster. Without a year = the nearest such date from `today`. */
function mentionedDate(text: string, today: DateOption): MentionedDate[] {
  const thisYear = Number(today.slice(0, 4));
  const result: MentionedDate[] = [];
  for (const m of text.matchAll(NAMED_DATE_PATTERN)) {
    const month = MONTHS[m.slice(2, 14).findIndex(Boolean)]![0];
    const year = m[14];
    let date = validDate(Number(m[1]), month, Number(year ?? thisYear));
    if (date && !year && date < today) {
      date = validDate(Number(m[1]), month, thisYear + 1);
    }
    if (date) result.push({ date, start: m.index });
  }
  for (const m of text.matchAll(NUMERIC_DATE_PATTERN)) {
    const year = m[4]!.length === 2 ? 2000 + Number(m[4]) : Number(m[4]);
    const date = validDate(Number(m[1]), Number(m[3]), year);
    if (date) result.push({ date, start: m.index });
  }
  return result.toSorted((a, b) => a.start - b.start);
}

const RECURRING_PATTERN = new RegExp(
  String.raw`${START}(?:setiap|tiap|rutin|pekanan|mingguan)${END}(?!\s*bulan)`,
  "u",
);

/**
 * Lecture pattern from a poster:
 * - day name + "pekan ke-N" → monthly;
 * - "setiap/tiap/rutin" + day name → weekly;
 * - Gregorian date → one-off (unconfirmed when the day name does not match);
 * - day name only → weekly, unconfirmed.
 */
export function readPattern(text: string, today: DateOption): Column<Pattern> | null {
  const dayList = mentionedDays(text);
  const hasNight = dayList.some((h) => h.night);

  for (const h of dayList) {
    const week = weekAfter(text, h.end);
    if (!week) continue;
    const weeksOfMonth = [...new Set(week.filter((n): n is number => n !== null))].toSorted(
      (a, b) => a - b,
    );
    return {
      value: { kind: "monthly", day: h.day, weeksOfMonth },
      confirmed: !h.night && week.every((n) => n !== null),
    };
  }

  const dateList = mentionedDate(text, today);
  const recurring = RECURRING_PATTERN.exec(text);
  if (recurring && dayList.length) {
    const lineEnd = text.indexOf("\n", recurring.index);
    const inline = dayList.filter(
      (h) => h.start > recurring.index && (lineEnd < 0 || h.start < lineEnd),
    );
    const days = sortDays((inline.length ? inline : dayList).map((h) => h.day));
    return {
      value: { kind: "weekly", days: days },
      confirmed: !hasNight && !dateList.length,
    };
  }

  const [first] = dateList;
  if (first) {
    const dayMatches = !dayList.length || dayList.some((h) => h.day === dayOf(first.date));
    const singleDate = dateList.every((t) => t.date === first.date);
    return {
      value: { kind: "one_off", date: first.date },
      confirmed: dayMatches && singleDate,
    };
  }

  if (dayList.length) {
    return {
      value: { kind: "weekly", days: sortDays(dayList.map((h) => h.day)) },
      confirmed: false,
    };
  }
  return null;
}
