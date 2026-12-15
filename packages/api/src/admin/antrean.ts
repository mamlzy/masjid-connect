import { antreanKajian } from "./antrean-kajian.ts";
import { antreanPemateri } from "./antrean-pemateri.ts";
import { antreanPerubahan } from "./antrean-perubahan.ts";
import { antreanTempat } from "./antrean-tempat.ts";
import { antreanUsulanEdit } from "./antrean-usulan-edit.ts";
import type { JenisAntrean } from "./item.ts";

/**
 * Semua jenis Usulan yang punya antrean di panel Admin (bentuknya di item.ts).
 * Urutan di sini = urutan tab. #11 (Tempat), #12 (Perubahan), #13 (Usulan Edit) cukup
 * menambah satu entri.
 */
export const ANTREAN = {
  kajian: antreanKajian,
  tempat: antreanTempat,
  pemateri: antreanPemateri,
  perubahan: antreanPerubahan,
  usulan_edit: antreanUsulanEdit,
} satisfies Record<string, JenisAntrean>;

export type JenisAntreanId = keyof typeof ANTREAN;
export const JENIS_ANTREAN = Object.keys(ANTREAN) as [JenisAntreanId, ...JenisAntreanId[]];
