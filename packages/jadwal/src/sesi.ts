import { jadwalSholat, type NamaSholat } from "./sholat.ts";
import { hariDari, tanggalDalam, type Hari, type Tanggal } from "./tanggal.ts";
import { instanKeJamLokal, waktuLokalKeInstan, type Jam, type ZonaWaktu } from "./zona.ts";

/** Selisih "ba'da sholat X" dari waktu sholat X. */
export const MENIT_BADA = 15;

export type Pola =
  /** Kajian Rutin mingguan: satu atau beberapa hari. */
  | { jenis: "mingguan"; hari: Hari[] }
  /** Kajian Rutin bulanan: kemunculan ke-N hari itu dalam bulan kalender (1-5). */
  | { jenis: "bulanan"; hari: Hari; pekanKe: number[] }
  /** Kajian Sekali. */
  | { jenis: "sekali"; tanggal: Tanggal };

export type WaktuKajian =
  /** Jam pasti dalam waktu lokal Tempat. */
  | { jenis: "jam"; jam: Jam }
  /** "Ba'da sholat X": diperkirakan waktu sholat X + 15 menit. */
  | { jenis: "bada"; sholat: NamaSholat };

/** Bagian Kajian yang dibutuhkan untuk menghitung Sesi. `P` adalah bentuk Pemateri milik pemanggil. */
export type Kajian<P> = {
  pola: Pola;
  waktu: WaktuKajian;
  pemateri: P[];
};

/**
 * Pengecualian untuk satu Sesi. Kolom tambahan (id, status, pengusul) boleh ada dan
 * dikembalikan apa adanya di `Sesi.perubahan`.
 */
export type Perubahan<P> =
  | { tanggal: Tanggal; jenis: "libur" }
  | { tanggal: Tanggal; jenis: "ganti_pemateri"; pemateri: P[] }
  | { tanggal: Tanggal; jenis: "ganti_jam"; jam: Jam };

export type TempatJadwal = { lat: number; lng: number; zonaWaktu: ZonaWaktu };

export type Sesi<P, C extends Perubahan<P> = Perubahan<P>> = {
  tanggal: Tanggal;
  hari: Hari;
  /** Jam mulai dalam waktu lokal Tempat. */
  jamMulai: Jam;
  /** Waktu mulai absolut. */
  mulai: Date;
  /** Jam mulai diperkirakan dari waktu sholat (tampil dengan "~"). */
  perkiraan: boolean;
  /** Pemateri efektif untuk Sesi ini. */
  pemateri: P[];
  /** Pemateri menurut pola, hanya ada bila Sesi ini ganti Pemateri. */
  pemateriSemula?: P[];
  libur: boolean;
  /** Ada Perubahan apa pun pada Sesi ini. */
  berubah: boolean;
  /** Perubahan yang berlaku pada Sesi ini, urut sesuai masukan. */
  perubahan: C[];
};

export type HitungSesiInput<P, C extends Perubahan<P>> = {
  kajian: Kajian<P>;
  perubahan?: C[];
  tempat: TempatJadwal;
  /** Rentang tanggal lokal Tempat, kedua ujung termasuk. */
  rentang: { dari: Tanggal; sampai: Tanggal };
};

export function hitungSesi<P, C extends Perubahan<P> = Perubahan<P>>({
  kajian,
  perubahan = [],
  tempat,
  rentang,
}: HitungSesiInput<P, C>): Sesi<P, C>[] {
  return tanggalDalam(rentang.dari, rentang.sampai)
    .filter((t) => cocokPola(kajian.pola, t))
    .map((tanggal) => {
      const berlaku = perubahan.filter((p) => p.tanggal === tanggal);
      const sesi: Sesi<P, C> = {
        tanggal,
        hari: hariDari(tanggal),
        ...mulaiMenurutPola(kajian.waktu, tempat, tanggal),
        pemateri: kajian.pemateri,
        libur: false,
        berubah: berlaku.length > 0,
        perubahan: berlaku,
      };
      for (const p of berlaku) {
        switch (p.jenis) {
          case "libur":
            sesi.libur = true;
            break;
          case "ganti_pemateri":
            sesi.pemateriSemula = kajian.pemateri;
            sesi.pemateri = p.pemateri;
            break;
          case "ganti_jam":
            sesi.jamMulai = p.jam;
            sesi.mulai = waktuLokalKeInstan(tanggal, p.jam, tempat.zonaWaktu);
            sesi.perkiraan = false;
            break;
        }
      }
      return sesi;
    });
}

function cocokPola(pola: Pola, tanggal: Tanggal): boolean {
  switch (pola.jenis) {
    case "mingguan":
      return pola.hari.includes(hariDari(tanggal));
    case "bulanan": {
      // Hari ke-1..7 dalam bulan adalah kemunculan pertama, 8..14 kedua, dst.
      const kemunculanKe = Math.ceil(Number(tanggal.slice(8, 10)) / 7);
      return hariDari(tanggal) === pola.hari && pola.pekanKe.includes(kemunculanKe);
    }
    case "sekali":
      return tanggal === pola.tanggal;
  }
}

function mulaiMenurutPola(
  waktu: WaktuKajian,
  tempat: TempatJadwal,
  tanggal: Tanggal,
): { jamMulai: Jam; mulai: Date; perkiraan: boolean } {
  if (waktu.jenis === "jam") {
    return {
      jamMulai: waktu.jam,
      mulai: waktuLokalKeInstan(tanggal, waktu.jam, tempat.zonaWaktu),
      perkiraan: false,
    };
  }
  const sholat = jadwalSholat(tempat, tanggal)[waktu.sholat].waktu;
  const mulai = new Date(sholat.getTime() + MENIT_BADA * 60_000);
  return { jamMulai: instanKeJamLokal(mulai, tempat.zonaWaktu), mulai, perkiraan: true };
}
