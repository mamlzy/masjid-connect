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

/** Tanggal kalender di zona itu untuk sebuah waktu absolut, misal "hari ini" di Tempat. */
export function tanggalLokal(waktu: Date, zona: ZonaWaktu): string {
  return new Date(waktu.getTime() + OFFSET_JAM[zona] * 3_600_000).toISOString().slice(0, 10);
}

const ZONA_IANA: Record<string, ZonaWaktu> = {
  "Asia/Jakarta": "WIB",
  "Asia/Pontianak": "WIB",
  "Asia/Makassar": "WITA",
  "Asia/Jayapura": "WIT",
};

/**
 * Zona Indonesia dari nama zona IANA (misal zona perangkat pengunjung), atau null.
 * Satu-satunya peta IANA ke WIB/WITA/WIT; zona dari koordinat ada di `@workspace/api`.
 */
export function zonaDariIana(iana: string): ZonaWaktu | null {
  return ZONA_IANA[iana] ?? null;
}

/**
 * Jam lokal Tempat dengan label zona, misal "19:30 WITA". Bila zona pengunjung berbeda,
 * ditambah konversinya: "19:30 WITA (18:30 WIB)".
 */
export function formatJam(
  jam: Jam,
  zonaTempat: ZonaWaktu,
  zonaPengunjung?: ZonaWaktu | null,
): string {
  const utama = `${jam} ${zonaTempat}`;
  if (!zonaPengunjung || zonaPengunjung === zonaTempat) return utama;
  const selisih = (OFFSET_JAM[zonaPengunjung] - OFFSET_JAM[zonaTempat]) * 60;
  const menit = (((keMenit(jam) + selisih) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(menit / 60)).padStart(2, "0");
  const mm = String(menit % 60).padStart(2, "0");
  return `${utama} (${hh}:${mm} ${zonaPengunjung})`;
}
