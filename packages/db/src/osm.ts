/**
 * OSM rules shared by the OSM import (packages/api) and the Photon address search (web).
 * Constants and pure functions only (no imports) so web can use them.
 */

/** Mushola/Musholla/Musala (and spelling variants), Surau, Langgar → Musholla. */
const MUSALLA_PATTERN = /\b(mush?[ao]ll?ah?|surau|langgar)\b/i;

/** Place kinds that can be guessed for Islamic places of worship in OSM. */
export type OsmKind = "mosque" | "musalla";

/** Place kind for an Islamic place of worship in OSM, guessed from its name. */
export function guessOsmKind(name: string): OsmKind {
  return MUSALLA_PATTERN.test(name) ? "musalla" : "mosque";
}

/** Name clearly marks an Islamic place of worship (used when the `religion` tag is unreadable). */
export function islamicWorshipPlaceName(name: string): boolean {
  return /\b(masjid|mesjid|mosque)\b/i.test(name) || MUSALLA_PATTERN.test(name);
}
