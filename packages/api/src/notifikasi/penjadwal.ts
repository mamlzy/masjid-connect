import { kirimAntrean, type DepsNotifikasi } from "./kirim.ts";

export type { DepsNotifikasi };

/** Satu putaran penjadwal notifikasi: antrekan pengingat, lalu kirim antrean. */
export async function jalankanPenjadwal(deps: DepsNotifikasi): Promise<void> {
  await kirimAntrean(deps);
}
