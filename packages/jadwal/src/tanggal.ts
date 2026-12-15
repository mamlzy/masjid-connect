/** Tanggal kalender lokal Tempat, format `YYYY-MM-DD`. */
export type Tanggal = string;

/** Hari dalam pekan. Pekan dimulai Senin; hari ketujuh adalah Ahad (GLOSSARY.md). */
export type Hari = "senin" | "selasa" | "rabu" | "kamis" | "jumat" | "sabtu" | "ahad";

/** Urutan hari dalam pekan, Senin sampai Ahad. */
export const HARI: readonly Hari[] = ["senin", "selasa", "rabu", "kamis", "jumat", "sabtu", "ahad"];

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
