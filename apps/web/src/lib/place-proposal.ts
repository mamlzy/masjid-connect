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
 * Fields after picking an OSM mosque/musalla in the search box. Name and kind are filled
 * from the suggestion when still empty, or when still exactly the previous suggestion
 * (`previousSuggestion`), so picking another mosque replaces them. A name the User typed
 * or changed, and a kind they picked, are never overwritten.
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

/** Same rules as the server (`place.propose`), so messages show before submitting. */
export function validatePlace(fields: PlaceFields): PlaceErrors {
  const wrong: PlaceErrors = {};
  if (!fields.kind) wrong.kind = "Pilih jenis Tempat";
  const name = fields.name.trim();
  if (!name) wrong.name = "Nama wajib diisi";
  else if (name.length > 120) wrong.name = "Nama terlalu panjang";
  if (fields.landmark.trim().length > 200) wrong.landmark = "Patokan terlalu panjang";
  return wrong;
}

/** Sample name per kind, for the placeholder. */
export const SAMPLE_NAMES: Record<PlaceKind, string> = {
  mosque: "Misal: Masjid Al-Ikhlas",
  musalla: "Misal: Musholla Nurul Huda",
  building: "Misal: Aula Serbaguna RW 05",
  open_space: "Misal: Lapangan Taman Kota",
};
