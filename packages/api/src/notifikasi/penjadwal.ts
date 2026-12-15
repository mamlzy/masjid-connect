import { kirimAntrean, type DepsNotifikasi } from "./kirim.ts";
import { antrekanPengingat } from "./pengingat.ts";

export type { DepsNotifikasi };

/** Satu putaran penjadwal notifikasi: antrekan pengingat, lalu kirim antrean. */
export async function jalankanPenjadwal(deps: DepsNotifikasi): Promise<void> {
  await antrekanPengingat(deps);
  await kirimAntrean(deps);
}
