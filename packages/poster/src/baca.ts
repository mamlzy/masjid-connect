import type { Pola, Tanggal, WaktuKajian } from "@workspace/jadwal";

import { bacaAudiens, bacaJudulTema, bacaLinkLive, type AudiensPoster } from "./lain.ts";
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
  judul: Kolom<string> | null;
  pola: Kolom<Pola> | null;
  waktu: Kolom<WaktuKajian> | null;
  pemateri: Kolom<PemateriTerbaca<P>>[];
  tema: Kolom<string> | null;
  /** Hanya bila poster menulis "khusus …"; selain itu biarkan Umum. */
  audiens: Kolom<AudiensPoster> | null;
  linkLive: Kolom<string> | null;
}

/**
 * Pembaca teks poster (seam 3): teks mentah hasil OCR → isian form Usulan Kajian parsial.
 * Fungsi murni. Kolom yang tidak terbaca bernilai `null` (atau `[]`), tidak pernah ditebak;
 * kolom yang terbaca tapi meragukan ber-`yakin: false`. Pengguna selalu meninjau sebelum kirim.
 */
export function bacaPoster<P extends PemateriDikenal>(
  teks: string,
  opsi: OpsiBaca<P>,
): HasilPoster<P> {
  const asli = rapikan(teks);
  const t = asli.toLowerCase();
  const { judul, tema } = bacaJudulTema(asli);
  return {
    judul,
    pola: bacaPola(t, opsi.hariIni),
    waktu: bacaWaktu(t),
    pemateri: bacaPemateri(asli, opsi.pemateri ?? []),
    tema,
    audiens: bacaAudiens(t),
    linkLive: bacaLinkLive(asli),
  };
}
