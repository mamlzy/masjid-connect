/** Zona waktu Indonesia. Tidak ada daylight saving, jadi offset-nya tetap. */
export type ZonaWaktu = "WIB" | "WITA" | "WIT";

const OFFSET_JAM: Record<ZonaWaktu, number> = { WIB: 7, WITA: 8, WIT: 9 };

/** Jam lokal `HH:MM` (24 jam). */
export type Jam = string;

function keMenit(jam: Jam): number {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(jam);
  if (!m) throw new RangeError(`Jam tidak valid: ${jam}`);
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Waktu absolut untuk tanggal + jam lokal di zona itu. */
export function waktuLokalKeInstan(tanggal: string, jam: Jam, zona: ZonaWaktu): Date {
  const tengahMalamUtc = Date.parse(`${tanggal}T00:00:00Z`);
  return new Date(tengahMalamUtc + (keMenit(jam) - OFFSET_JAM[zona] * 60) * 60_000);
}

/** Jam lokal `HH:MM` dari waktu absolut, dibulatkan ke bawah ke menit. */
export function instanKeJamLokal(waktu: Date, zona: ZonaWaktu): Jam {
  return new Date(waktu.getTime() + OFFSET_JAM[zona] * 3_600_000).toISOString().slice(11, 16);
}
