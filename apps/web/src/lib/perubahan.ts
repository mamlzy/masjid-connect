import { BATAS_HARI_PERUBAHAN, tambahHari } from "@workspace/jadwal";

import type { Inputs } from "@/lib/orpc";
import type { SesiTempat } from "@/lib/tempat";
import { genderPemateriBaru, type KesalahanIsian, type PemateriIsian } from "@/lib/usulan-kajian";

export type JenisPerubahan = SesiTempat["perubahan"][number]["jenis"];

export const NAMA_PERUBAHAN: Record<JenisPerubahan, string> = {
  libur: "Libur",
  ganti_pemateri: "Ganti Pemateri",
  ganti_jam: "Ganti jam",
};

export interface IsianPerubahan {
  jenis: JenisPerubahan;
  pemateri: PemateriIsian[];
  jam: string;
}

/**
 * Tombol "Ada perubahan?" hanya untuk Sesi yang belum mulai dalam 30 hari ke depan.
 * Server memeriksa ulang (`sesiBisaDiubah`); ini hanya supaya tombolnya tidak muncul percuma.
 */
export function sesiBisaDicatat(sesi: SesiTempat, hariIni: string, sekarang: number): boolean {
  return (
    sesi.tanggal >= hariIni &&
    sesi.tanggal <= tambahHari(hariIni, BATAS_HARI_PERUBAHAN) &&
    Date.parse(sesi.mulai) > sekarang
  );
}

/** Pesan per kolom, sama dengan aturan server. Kunci `jam` dan `pemateri.*` (PilihPemateri). */
export function validasiPerubahan(isian: IsianPerubahan): KesalahanIsian & { jam?: string } {
  const salah: KesalahanIsian & { jam?: string } = {};
  if (isian.jenis === "ganti_jam" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(isian.jam)) {
    salah.jam = "Isi jam baru";
  }
  if (isian.jenis === "ganti_pemateri") {
    for (const p of isian.pemateri) {
      if (p.jenis !== "baru") continue;
      if (!p.nama.trim()) salah[`pemateri.${p.kunci}.nama`] = "Nama Pemateri wajib diisi";
      if (!genderPemateriBaru(p)) salah[`pemateri.${p.kunci}.gender`] = "Pilih gender";
    }
  }
  return salah;
}

export function keInputPerubahan(
  kajianId: string,
  tanggal: string,
  isian: IsianPerubahan,
): Inputs["perubahan"]["catat"] {
  switch (isian.jenis) {
    case "libur":
      return { kajianId, tanggal, jenis: "libur" };
    case "ganti_jam":
      return { kajianId, tanggal, jenis: "ganti_jam", jam: isian.jam };
    case "ganti_pemateri":
      return {
        kajianId,
        tanggal,
        jenis: "ganti_pemateri",
        pemateri: isian.pemateri.map((p) =>
          p.jenis === "ada"
            ? { id: p.id }
            : {
                baru: {
                  nama: p.nama.trim(),
                  gelar: p.gelar.trim() || undefined,
                  gender: genderPemateriBaru(p) ?? undefined,
                  alias: p.alias
                    .split(",")
                    .map((a) => a.trim())
                    .filter(Boolean),
                },
              },
        ),
      };
  }
}
