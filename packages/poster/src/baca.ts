import type { Pola, Tanggal, WaktuKajian } from "@workspace/jadwal";

import { bacaPola } from "./pola.ts";
import { rapikan } from "./teks.ts";
import { bacaWaktu } from "./waktu.ts";

/** Satu kolom hasil bacaan. `yakin: false` = tandai di form agar Pengguna memeriksanya. */
export interface Kolom<T> {
  nilai: T;
  yakin: boolean;
}

export interface OpsiBaca {
  /** Tanggal hari ini (lokal Tempat), untuk melengkapi tanggal poster yang tanpa tahun. */
  hariIni: Tanggal;
}

export interface HasilPoster {
  pola: Kolom<Pola> | null;
  waktu: Kolom<WaktuKajian> | null;
}

export function bacaPoster(teks: string, opsi: OpsiBaca): HasilPoster {
  const t = rapikan(teks);
  return { pola: bacaPola(t, opsi.hariIni), waktu: bacaWaktu(t) };
}
