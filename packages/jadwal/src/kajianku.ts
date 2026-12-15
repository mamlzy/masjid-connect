import { KELOMPOK_WAKTU, kelompokWaktu, type KelompokWaktu } from "./kelompok.ts";
import { hitungSesi, type Kajian, type Perubahan, type Sesi } from "./sesi.ts";
import { pekanDari, type Hari, type Tanggal } from "./tanggal.ts";
import { tanggalLokal, type Jam, type ZonaWaktu } from "./zona.ts";

/** Kajian dengan id; kolom lain (judul, audiens, ...) dikembalikan apa adanya. */
export type KajianKajianku<P> = Kajian<P> & { id: string };

/** Tempat dengan id dan lokasi; kolom lain (nama, jenis) dikembalikan apa adanya. */
export type TempatKajianku = {
  id: string;
  lokasi: { lat: number; lng: number };
  zonaWaktu: ZonaWaktu;
};

/** Perubahan yang tercatat (Ditolak sudah dibuang), urut waktu dibuat. */
export type PerubahanTercatat<P> = Perubahan<P> & {
  id: string;
  status: "usulan" | "terverifikasi";
};

/**
 * Semua yang dibutuhkan untuk menyusun Kajianku dalam `rentang`: Kajian kandidat beserta
 * Tempat dan Perubahan-nya, apa yang diikuti, dan Kehadiran Pengguna.
 */
export type DataKajianku<
  K extends KajianKajianku<P>,
  T extends TempatKajianku,
  P extends { id: string },
> = {
  /** Tanggal lokal Tempat yang Perubahan dan Kehadirannya termuat, inklusif. */
  rentang: { dari: Tanggal; sampai: Tanggal };
  kajian: { kajian: K; tempat: T; perubahan: PerubahanTercatat<P>[] }[];
  pemateriDiikuti: string[];
  tempatDiikuti: string[];
  hadir: { kajianId: string; tanggal: Tanggal }[];
};

/** Sesi dalam bentuk JSON (seperti keluaran API). */
export type SesiKajianku<P> = {
  tanggal: Tanggal;
  hari: Hari;
  jamMulai: Jam;
  /** ISO. */
  mulai: string;
  perkiraan: boolean;
  libur: boolean;
  berubah: boolean;
  pemateri: P[];
  pemateriSemula: P[] | null;
  perubahan: { id: string; jenis: Perubahan<P>["jenis"]; status: "usulan" | "terverifikasi" }[];
};

/** Sesi dari `hitungSesi` ke bentuk JSON keluaran API. */
export function sesiKeJson<P>(s: Sesi<P, PerubahanTercatat<P>>): SesiKajianku<P> {
  return {
    tanggal: s.tanggal,
    hari: s.hari,
    jamMulai: s.jamMulai,
    mulai: s.mulai.toISOString(),
    perkiraan: s.perkiraan,
    libur: s.libur,
    berubah: s.berubah,
    pemateri: s.pemateri,
    pemateriSemula: s.pemateriSemula ?? null,
    perubahan: s.perubahan.map(({ id, jenis, status }) => ({ id, jenis, status })),
  };
}

export type Kajianku<K, T, P> = {
  hariIni: Tanggal;
  sekarang: string;
  hari: {
    tanggal: Tanggal;
    hari: Hari;
    kelompok: {
      waktu: KelompokWaktu;
      sesi: { kajian: K; tempat: T; sesi: SesiKajianku<P>; hadir: boolean }[];
    }[];
  }[];
};

/**
 * Timeline Kajianku sepekan (Senin..Ahad yang memuat `tanggal`, atau hari ini WIB).
 * Sesi ikut bila Tempat-nya diikuti, Pemateri tetap Kajian-nya diikuti, atau Pemateri
 * efektif Sesi itu (ganti Pemateri) diikuti. Dipakai server (`kajianku.pekan`) dan klien
 * saat offline, supaya hasilnya sama persis.
 */
export function susunKajianku<
  K extends KajianKajianku<P>,
  T extends TempatKajianku,
  P extends { id: string },
>(
  data: DataKajianku<K, T, P>,
  { sekarang, tanggal }: { sekarang: Date; tanggal?: Tanggal },
): Kajianku<K, T, P> {
  const hariIni = tanggalLokal(sekarang, "WIB");
  const hariPekan = pekanDari(tanggal ?? hariIni);
  const rentang = { dari: hariPekan[0]!.tanggal, sampai: hariPekan[6]!.tanggal };
  const hadir = new Set(data.hadir.map((h) => `${h.kajianId}|${h.tanggal}`));

  const semua = sesiDiikuti(data, rentang).map(({ kajian, tempat, sesi: s }) => ({
    waktu: kelompokWaktu({ ...tempat.lokasi, zonaWaktu: tempat.zonaWaktu }, s.tanggal, s.jamMulai),
    item: {
      kajian,
      tempat,
      sesi: sesiKeJson(s),
      hadir: hadir.has(`${kajian.id}|${s.tanggal}`),
    },
  }));
  // Urut waktu mulai; bila sama, menurut id Kajian supaya server dan klien sama.
  const urut = semua.toSorted(
    (a, b) =>
      a.item.sesi.mulai.localeCompare(b.item.sesi.mulai) ||
      a.item.kajian.id.localeCompare(b.item.kajian.id),
  );

  return {
    hariIni,
    sekarang: sekarang.toISOString(),
    hari: hariPekan.map(({ tanggal: t, hari }) => ({
      tanggal: t,
      hari,
      kelompok: KELOMPOK_WAKTU.flatMap((waktu) => {
        const sesi = urut
          .filter((x) => x.item.sesi.tanggal === t && x.waktu === waktu)
          .map((x) => x.item);
        return sesi.length ? [{ waktu, sesi }] : [];
      }),
    })),
  };
}

/**
 * Sesi dalam `rentang` yang ikut Kajianku: Tempat-nya diikuti, Pemateri tetap Kajian-nya
 * diikuti, atau Pemateri efektif Sesi itu (ganti Pemateri) diikuti. Termasuk Sesi libur.
 * Dipakai `susunKajianku` dan pengingat push di server.
 */
export function sesiDiikuti<
  K extends KajianKajianku<P>,
  T extends TempatKajianku,
  P extends { id: string },
>(
  data: Pick<DataKajianku<K, T, P>, "kajian" | "pemateriDiikuti" | "tempatDiikuti">,
  rentang: { dari: Tanggal; sampai: Tanggal },
): { kajian: K; tempat: T; sesi: Sesi<P, PerubahanTercatat<P>> }[] {
  const idPemateri = new Set(data.pemateriDiikuti);
  const idTempat = new Set(data.tempatDiikuti);
  return data.kajian.flatMap(({ kajian, tempat, perubahan }) => {
    const lokasi = { ...tempat.lokasi, zonaWaktu: tempat.zonaWaktu };
    const ikutSemua = idTempat.has(tempat.id) || kajian.pemateri.some((p) => idPemateri.has(p.id));
    return hitungSesi({ kajian, perubahan, tempat: lokasi, rentang })
      .filter((s) => ikutSemua || s.pemateri.some((p) => idPemateri.has(p.id)))
      .map((sesi) => ({ kajian, tempat, sesi }));
  });
}
