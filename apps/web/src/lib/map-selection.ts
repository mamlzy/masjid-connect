import type { Outputs } from "@/lib/orpc";

import { selectAction, type MapSearchResult } from "./map-search";
import type { MapFocus } from "./map/focus";

/** Isi sheet ringkasan Tempat di Peta: dari pin yang diketuk, atau dari hasil pencarian. */
export type SummaryContent = Pick<
  Outputs["map"]["place"]["places"][number],
  "id" | "kind" | "name" | "address" | "location" | "status"
>;

/** Yang dilakukan halaman Peta saat hasil pencarian dipilih. */
export interface MapSelection {
  focus: MapFocus;
  /** Ringkasan yang dibuka, atau null supaya sheet kembali ke "Daftar di area ini". */
  summary: SummaryContent | null;
}

/**
 * Tempat: terbang ke sana dan buka ringkasannya, sama seperti mengetuk pin. Ringkasan diisi
 * dari hasil pencarian, jadi tidak bergantung pada pin yang sedang dimuat di layer peta.
 * Alamat: hanya menggerakkan peta; daftar di sheet mengikuti area baru.
 */
export function mapSelection(result: MapSearchResult): MapSelection {
  const { focus } = selectAction(result);
  if (result.kind === "address") return { focus, summary: null };
  const { id, kind, name, address, location, status } = result.place;
  return { focus, summary: { id, kind, name, address, location, status } };
}
