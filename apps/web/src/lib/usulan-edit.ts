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
    jenisPola: pola.kind,
    hariMingguan: pola.kind === "weekly" ? pola.days : [],
    hariBulanan: pola.kind === "monthly" ? pola.day : null,
    pekanKe: pola.kind === "monthly" ? pola.weeksOfMonth : [],
    tanggal: pola.kind === "one_off" ? pola.date : "",
    jenisWaktu: waktu.kind,
    jam: waktu.kind === "fixed" ? waktu.time : "",
    sholat: waktu.kind === "after_prayer" ? waktu.prayer : null,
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
