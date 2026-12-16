/** Calendar date local to the Place, `YYYY-MM-DD`. */
export type DateOption = string;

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
function toUtc(date: DateOption): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new RangeError(`Invalid date: ${date}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function fromUtc(d: Date): DateOption {
  return d.toISOString().slice(0, 10);
}

export function addDays(date: DateOption, n: number): DateOption {
  return fromUtc(new Date(toUtc(date).getTime() + n * MS_PER_DAY));
}

export function dayOf(date: DateOption): Day {
  // getUTCDay: 0 = Sunday. Shift so 0 = Monday.
  return DAYS[(toUtc(date).getUTCDay() + 6) % 7]!;
}

/** All dates from `from` to `until`, both inclusive. */
export function datesWithin(from: DateOption, until: DateOption): DateOption[] {
  const result: DateOption[] = [];
  for (let t = from; t <= until; t = addDays(t, 1)) result.push(t);
  return result;
}

/** The seven days of the week (Monday to Sunday) containing that date. */
export function weekOf(date: DateOption): { date: DateOption; day: Day }[] {
  const monday = addDays(date, -DAYS.indexOf(dayOf(date)));
  return DAYS.map((day, i) => ({ date: addDays(monday, i), day }));
}
