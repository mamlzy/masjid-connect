import type { Outputs } from "@/lib/orpc";

import { selectAction, type MapSearchResult } from "./map-search";
import type { MapFocus } from "./map/focus";

/** Content of the Place summary sheet on the Map: from a tapped pin, or a search result. */
export type SummaryContent = Pick<
  Outputs["map"]["places"]["places"][number],
  "id" | "kind" | "name" | "address" | "location" | "status"
>;

/** What the Map page does when a search result is picked. */
export interface MapSelection {
  focus: MapFocus;
  /** The summary to open, or null so the sheet goes back to "Daftar di area ini". */
  summary: SummaryContent | null;
}

/**
 * Place: fly there and open its summary, same as tapping its pin. The summary is filled
 * from the search result, so it doesn't depend on which pins the map layer has loaded.
 * Address: only moves the map; the sheet's list follows the new area.
 */
export function mapSelection(result: MapSearchResult): MapSelection {
  const { focus } = selectAction(result);
  if (result.kind === "address") return { focus, summary: null };
  const { id, kind, name, address, location, status } = result.place;
  return { focus, summary: { id, kind, name, address, location, status } };
}
