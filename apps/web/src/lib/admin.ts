import { useQueryClient } from "@tanstack/react-query";

import { orpc, type Outputs } from "@/lib/orpc";

export type JenisAntrean = Outputs["admin"]["antrean"]["ringkasan"][number]["jenis"];
export type ItemAntrean = Outputs["admin"]["antrean"]["daftar"][number];
export type AkunDitahan = Outputs["admin"]["ditahan"]["daftar"][number];
export type LaporanFoto = Outputs["admin"]["laporan"]["daftar"][number];
export type FotoPemateriMenunggu = Outputs["admin"]["fotoPemateri"]["daftar"][number];

/**
 * Setelah aksi Admin: segarkan data panel dan semua data publik yang mungkin berubah
 * (status, Kajian Berhenti, isian akun yang dipulihkan).
 */
export function useSegarkanSetelahAksi() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all(
      [
        orpc.admin,
        orpc.pengaturan,
        orpc.konfirmasi,
        orpc.tempat,
        orpc.peta,
        orpc.sesi,
        orpc.kajianku,
        orpc.cari,
        orpc.pemateri,
        orpc.bagikan,
      ].map((r) => queryClient.invalidateQueries({ queryKey: r.key() })),
    );
}

/** "baru saja", "5 menit lalu", "3 hari lalu". */
export function waktuLalu(iso: string, sekarang = Date.now()): string {
  const menit = Math.max(0, Math.round((sekarang - new Date(iso).getTime()) / 60_000));
  if (menit < 1) return "baru saja";
  if (menit < 60) return `${menit} menit lalu`;
  const jam = Math.round(menit / 60);
  if (jam < 24) return `${jam} jam lalu`;
  return `${Math.round(jam / 24)} hari lalu`;
}
