/** Calendar date local to the Place, `YYYY-MM-DD`. */
export type LocalDate = string;

/** Day of the week. Weeks start on Monday; the seventh day is Sunday (Ahad, GLOSSARY.md). */
export type Day =
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday"
  | "sunday";

/** Days of the week in order, Monday to Sunday. */
export const DAYS: readonly Day[] = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

const DAY_NAMES: Record<Day, string> = {
  monday: "Senin",
  tuesday: "Selasa",
  wednesday: "Rabu",
  thursday: "Kamis",
  friday: "Jumat",
  saturday: "Sabtu",
  sunday: "Ahad",
};

/** Day name for display. The seventh day is written "Ahad", not "Minggu". */
export function dayName(day: Day): string {
  return DAY_NAMES[day];
}

const MS_PER_DAY = 86_400_000;

// Dates are treated as UTC midnight so day arithmetic does not depend on the runtime time zone.
function toUtc(date: LocalDate): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new RangeError(`Invalid date: ${date}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function fromUtc(d: Date): LocalDate {
  return d.toISOString().slice(0, 10);
}

export function addDays(date: LocalDate, n: number): LocalDate {
  return fromUtc(new Date(toUtc(date).getTime() + n * MS_PER_DAY));
}

export function dayOf(date: LocalDate): Day {
  // getUTCDay: 0 = Sunday. Shift so 0 = Monday.
  return DAYS[(toUtc(date).getUTCDay() + 6) % 7]!;
}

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

/**
 * Date for display: "Sabtu, 20 Desember 2026", or with `month: "short"` "Sabtu, 20 Des 2026"
 * (the short month is the first three letters).
 */
export function formatDate(date: LocalDate, month: "long" | "short" = "long"): string {
  const d = toUtc(date);
  const name = MONTH_NAMES[d.getUTCMonth()]!;
  return `${dayName(dayOf(date))}, ${d.getUTCDate()} ${month === "short" ? name.slice(0, 3) : name} ${d.getUTCFullYear()}`;
}

/** Day and date without the year, for dates close by: "Sabtu, 9 Januari". */
export function formatDayMonth(date: LocalDate): string {
  return formatDate(date).replace(/ \d+$/, "");
}

/** "a", "a & b", "a, b & c". */
export function joinList(list: readonly string[]): string {
  if (list.length <= 1) return list.join("");
  return `${list.slice(0, -1).join(", ")} & ${list.at(-1)}`;
}

/** All dates from `from` to `until`, both inclusive. */
export function datesWithin(from: LocalDate, until: LocalDate): LocalDate[] {
  const result: LocalDate[] = [];
  for (let date = from; date <= until; date = addDays(date, 1)) result.push(date);
  return result;
}

/** The seven days of the week (Monday to Sunday) containing that date. */
export function weekOf(date: LocalDate): { date: LocalDate; day: Day }[] {
  const monday = addDays(date, -DAYS.indexOf(dayOf(date)));
  return DAYS.map((day, i) => ({ date: addDays(monday, i), day }));
}
