import type { Pola, Tanggal, WaktuKajian } from "@workspace/jadwal";

import { bacaPemateri, type PemateriDikenal, type PemateriTerbaca } from "./pemateri.ts";
import { bacaPola } from "./pola.ts";
import { rapikan } from "./teks.ts";
import { bacaWaktu } from "./waktu.ts";

/** Satu kolom hasil bacaan. `yakin: false` = tandai di form agar Pengguna memeriksanya. */
export interface Kolom<T> {
  nilai: T;
  yakin: boolean;
}

export interface OpsiBaca<P extends PemateriDikenal> {
  /** Tanggal hari ini (lokal Tempat), untuk melengkapi tanggal poster yang tanpa tahun. */
  hariIni: Tanggal;
  /** Pemateri yang mungkin disebut di poster, misalnya hasil `pemateri.cari` atas `calonPemateri`. */
  pemateri?: readonly P[];
}

export interface HasilPoster<P extends PemateriDikenal = PemateriDikenal> {
  pola: Kolom<Pola> | null;
  waktu: Kolom<WaktuKajian> | null;
  pemateri: Kolom<PemateriTerbaca<P>>[];
}

export function bacaPoster<P extends PemateriDikenal>(
  teks: string,
  opsi: OpsiBaca<P>,
): HasilPoster<P> {
  const asli = rapikan(teks);
  const t = asli.toLowerCase();
  return {
    pola: bacaPola(t, opsi.hariIni),
    waktu: bacaWaktu(t),
    pemateri: bacaPemateri(asli, opsi.pemateri ?? []),
  };
}
