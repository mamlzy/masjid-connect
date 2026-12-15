import type { Inputs, Outputs } from "@/lib/orpc";
import { ISIAN_AWAL, keInput, type IsianKajian } from "@/lib/usulan-kajian";

export type UsulanEditRingkas = Outputs["usulanEdit"]["daftar"][number];
type KajianSekarang = Outputs["bagikan"]["kajian"]["kajian"];

/** Isian form Kajian yang sudah terisi data Kajian saat ini, untuk Usulan Edit. */
export function isianDariKajian(k: KajianSekarang): IsianKajian {
  const { pola, waktu } = k;
  return {
    ...ISIAN_AWAL,
    judul: k.judul,
    jenisPola: pola.jenis,
    hariMingguan: pola.jenis === "mingguan" ? pola.hari : [],
    hariBulanan: pola.jenis === "bulanan" ? pola.hari : null,
    pekanKe: pola.jenis === "bulanan" ? pola.pekanKe : [],
    tanggal: pola.jenis === "sekali" ? pola.tanggal : "",
    jenisWaktu: waktu.jenis,
    jam: waktu.jenis === "jam" ? waktu.jam : "",
    sholat: waktu.jenis === "bada" ? waktu.sholat : null,
    pemateri: k.pemateri.map((p) => ({
      jenis: "ada",
      id: p.id,
      nama: p.nama,
      gelar: p.gelar,
      gender: p.gender,
    })),
    tema: k.tema ?? "",
    audiens: k.audiens,
  };
}

/**
 * Isian yang sudah lolos validasi menjadi input `usulanEdit.usulkanKajian`. Semua kolom
 * dikirim; server hanya menyimpan yang berbeda dari data sekarang. Tema kosong = dihapus.
 */
export function keInputEdit(
  kajianId: string,
  isian: IsianKajian,
): Inputs["usulanEdit"]["usulkanKajian"] {
  const { judul, pola, waktu, pemateri, audiens } = keInput("", isian);
  return { kajianId, judul, pola, waktu, pemateri, audiens, tema: isian.tema.trim() };
}
