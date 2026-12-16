import { lectures, places } from "@workspace/db";
import type { Jam } from "@workspace/jadwal";
import { and, eq, isNotNull, type SQL } from "drizzle-orm";
import { z } from "zod";

/** Filter penemuan Sesi (Beranda, dan nanti chip Peta). Semua opsional. */
export const FilterSesiSchema = z.object({
  /** Sembunyikan Kajian atau Tempat yang masih Usulan. */
  hanyaTerverifikasi: z.boolean().optional(),
  /** Hanya Kajian khusus muslimah. */
  khususMuslimah: z.boolean().optional(),
  /** Hanya Kajian yang punya link live. */
  adaLive: z.boolean().optional(),
  /** Rentang jam mulai Sesi (lokal Tempat). Kosong atau tidak diisi: semua. */
  waktu: z.array(z.enum(["pagi", "siang", "malam"])).optional(),
});

export type FilterSesi = z.infer<typeof FilterSesiSchema>;

/** Syarat SQL atas `kajian` + `tempat` (sudah di-join) untuk filter yang tidak butuh Sesi. */
export function syaratFilter(filter: FilterSesi = {}): SQL | undefined {
  return and(
    filter.hanyaTerverifikasi ? eq(lectures.status, "verified") : undefined,
    filter.hanyaTerverifikasi ? eq(places.status, "verified") : undefined,
    filter.khususMuslimah ? eq(lectures.audience, "women") : undefined,
    filter.adaLive ? isNotNull(lectures.livestreamUrl) : undefined,
  );
}

/** Pagi sebelum 11:00, siang sebelum 18:00, sisanya malam. */
export function rentangWaktu(jam: Jam): "pagi" | "siang" | "malam" {
  if (jam < "11:00") return "pagi";
  if (jam < "18:00") return "siang";
  return "malam";
}

/** Filter yang bergantung pada Sesi (jam setelah Perubahan diterapkan). */
export function cocokFilterSesi(sesi: { jamMulai: Jam }, filter: FilterSesi = {}): boolean {
  return !filter.waktu?.length || filter.waktu.includes(rentangWaktu(sesi.jamMulai));
}
