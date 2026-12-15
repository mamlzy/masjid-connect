import { hariDari, namaHari, tambahHari, type Tanggal } from "@workspace/jadwal";

/** Chip penemuan di Peta dan Beranda. */
export type Chip = "terverifikasi" | "hari-ini" | "muslimah" | "pagi" | "siang" | "malam" | "live";

/** Filter Sesi yang diterima `sesi.sekitar`, `sesi.diArea`, dan `peta.tempat`. */
export interface FilterSesi {
  hanyaTerverifikasi?: boolean;
  khususMuslimah?: boolean;
  adaLive?: boolean;
  waktu?: ("pagi" | "siang" | "malam")[];
}

const RENTANG = ["pagi", "siang", "malam"] as const;

/**
 * Chip yang aktif menjadi filter API. `filter` undefined bila tidak ada syarat, supaya
 * kunci cache query sama dengan tanpa filter. "Hari ini" bukan syarat Kajian; ia memilih
 * rentang tanggal (`hariIni`).
 */
export function filterDariChip(chip: Iterable<Chip>): {
  filter: FilterSesi | undefined;
  hariIni: boolean;
} {
  const aktif = new Set(chip);
  const filter: FilterSesi = {};
  if (aktif.has("terverifikasi")) filter.hanyaTerverifikasi = true;
  if (aktif.has("muslimah")) filter.khususMuslimah = true;
  if (aktif.has("live")) filter.adaLive = true;
  const waktu = RENTANG.filter((r) => aktif.has(r));
  if (waktu.length) filter.waktu = waktu;
  return {
    filter: Object.keys(filter).length ? filter : undefined,
    hariIni: aktif.has("hari-ini"),
  };
}

/** Pilihan hari Beranda: `jumlah` hari mulai `hariIni`, "Hari ini", "Besok", lalu nama hari. */
export function pilihanHari(hariIni: Tanggal, jumlah = 7): { tanggal: Tanggal; label: string }[] {
  return Array.from({ length: jumlah }, (_, i) => {
    const tanggal = tambahHari(hariIni, i);
    const label = i === 0 ? "Hari ini" : i === 1 ? "Besok" : namaHari(hariDari(tanggal));
    return { tanggal, label };
  });
}
