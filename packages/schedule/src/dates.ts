/** Tanggal kalender lokal Tempat, format `YYYY-MM-DD`. */
export type DateOption = string;

/** Hari dalam pekan. Pekan dimulai Senin; hari ketujuh adalah Ahad (GLOSSARY.md). */
export type Day =
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday"
  | "sunday";

/** Urutan hari dalam pekan, Senin sampai Ahad. */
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

/** Nama hari untuk tampilan. Hari ketujuh ditulis "Ahad", bukan "Minggu". */
export function dayName(day: Day): string {
  return DAY_NAMES[day];
}

const MS_PER_DAY = 86_400_000;

// Tanggal dihitung sebagai tengah malam UTC agar aritmetika hari tidak bergantung zona runtime.
function toUtc(date: DateOption): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new RangeError(`Tanggal tidak valid: ${date}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function fromUtc(d: Date): DateOption {
  return d.toISOString().slice(0, 10);
}

export function addDays(date: DateOption, n: number): DateOption {
  return fromUtc(new Date(toUtc(date).getTime() + n * MS_PER_DAY));
}

export function dayOf(date: DateOption): Day {
  // getUTCDay: 0 = Minggu/Ahad. Geser agar 0 = Senin.
  return DAYS[(toUtc(date).getUTCDay() + 6) % 7]!;
}

/** Semua tanggal dari `dari` sampai `sampai`, keduanya termasuk. */
export function datesWithin(from: DateOption, until: DateOption): DateOption[] {
  const result: DateOption[] = [];
  for (let t = from; t <= until; t = addDays(t, 1)) result.push(t);
  return result;
}

/** Tujuh hari pekan (Senin sampai Ahad) yang memuat tanggal itu. */
export function weekOf(date: DateOption): { date: DateOption; day: Day }[] {
  const monday = addDays(date, -DAYS.indexOf(dayOf(date)));
  return DAYS.map((day, i) => ({ date: addDays(monday, i), day }));
}
