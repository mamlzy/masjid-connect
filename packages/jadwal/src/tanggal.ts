/** Tanggal kalender lokal Tempat, format `YYYY-MM-DD`. */
export type Tanggal = string;

/** Hari dalam pekan. Pekan dimulai Senin; hari ketujuh adalah Ahad (GLOSSARY.md). */
export type Hari =
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday"
  | "sunday";

/** Urutan hari dalam pekan, Senin sampai Ahad. */
export const HARI: readonly Hari[] = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

const NAMA_HARI: Record<Hari, string> = {
  monday: "Senin",
  tuesday: "Selasa",
  wednesday: "Rabu",
  thursday: "Kamis",
  friday: "Jumat",
  saturday: "Sabtu",
  sunday: "Ahad",
};

/** Nama hari untuk tampilan. Hari ketujuh ditulis "Ahad", bukan "Minggu". */
export function namaHari(hari: Hari): string {
  return NAMA_HARI[hari];
}

const MS_SEHARI = 86_400_000;

// Tanggal dihitung sebagai tengah malam UTC agar aritmetika hari tidak bergantung zona runtime.
function keUtc(tanggal: Tanggal): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tanggal);
  if (!m) throw new RangeError(`Tanggal tidak valid: ${tanggal}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function dariUtc(d: Date): Tanggal {
  return d.toISOString().slice(0, 10);
}

export function tambahHari(tanggal: Tanggal, n: number): Tanggal {
  return dariUtc(new Date(keUtc(tanggal).getTime() + n * MS_SEHARI));
}

export function hariDari(tanggal: Tanggal): Hari {
  // getUTCDay: 0 = Minggu/Ahad. Geser agar 0 = Senin.
  return HARI[(keUtc(tanggal).getUTCDay() + 6) % 7]!;
}

/** Semua tanggal dari `dari` sampai `sampai`, keduanya termasuk. */
export function tanggalDalam(dari: Tanggal, sampai: Tanggal): Tanggal[] {
  const hasil: Tanggal[] = [];
  for (let t = dari; t <= sampai; t = tambahHari(t, 1)) hasil.push(t);
  return hasil;
}

/** Tujuh hari pekan (Senin sampai Ahad) yang memuat tanggal itu. */
export function pekanDari(tanggal: Tanggal): { tanggal: Tanggal; hari: Hari }[] {
  const senin = tambahHari(tanggal, -HARI.indexOf(hariDari(tanggal)));
  return HARI.map((hari, i) => ({ tanggal: tambahHari(senin, i), hari }));
}
