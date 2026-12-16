import type { PlaceSuggestion } from "./map-search";
import type { Inputs, Outputs } from "./orpc";

export type PlaceKind = Inputs["place"]["propose"]["kind"];
export type SimilarPlaces = Outputs["place"]["checkDuplicates"][number];

export interface PlaceFields {
  kind: PlaceKind | null;
  name: string;
  landmark: string;
}

export const INITIAL_PLACE_FIELDS: PlaceFields = { kind: null, name: "", landmark: "" };

/**
 * Isian setelah memilih masjid/musholla OSM di kotak pencarian. Nama dan Jenis diisi
 * dari saran kalau masih kosong, atau kalau masih persis hasil saran sebelumnya
 * (`saranSebelumnya`), supaya memilih masjid lain mengganti isian itu. Nama yang
 * diketik atau diubah Pengguna dan Jenis yang dipilihnya tidak pernah ditimpa.
 */
export function fillFromSuggestion(
  fields: PlaceFields,
  suggestion: PlaceSuggestion | null,
  previousSuggestion: PlaceSuggestion | null = null,
): PlaceFields {
  if (!suggestion) return fields;
  const name = fields.name.trim();
  if (name && name !== previousSuggestion?.name) return fields;
  const kindFromSuggestion = !fields.kind || fields.kind === previousSuggestion?.kind;
  return {
    ...fields,
    name: suggestion.name,
    kind: kindFromSuggestion ? suggestion.kind : fields.kind,
  };
}

export type PlaceErrors = Partial<Record<keyof PlaceFields, string>>;

/** Aturan yang sama dengan server (`tempat.usulkan`), supaya pesan muncul sebelum dikirim. */
export function validatePlace(fields: PlaceFields): PlaceErrors {
  const wrong: PlaceErrors = {};
  if (!fields.kind) wrong.kind = "Pilih jenis Tempat";
  const name = fields.name.trim();
  if (!name) wrong.name = "Nama wajib diisi";
  else if (name.length > 120) wrong.name = "Nama terlalu panjang";
  if (fields.landmark.trim().length > 200) wrong.landmark = "Patokan terlalu panjang";
  return wrong;
}

/** Contoh nama per jenis, untuk placeholder. */
export const SAMPLE_NAMES: Record<PlaceKind, string> = {
  mosque: "Misal: Masjid Al-Ikhlas",
  musalla: "Misal: Musholla Nurul Huda",
  building: "Misal: Aula Serbaguna RW 05",
  open_space: "Misal: Lapangan Taman Kota",
};
