/** A point on the map, in degrees. */
export interface Point {
  lat: number;
  lng: number;
}

/** Area bounds on the map, in degrees. Same shape as `View.bounds`. */
export interface Bounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** Closest zoom when the map fits to area bounds (e.g. a small building). */
export const MAX_BOUNDS_ZOOM = 18;

/**
 * `PlaceMap` camera target: fly to a point + zoom, or fit to area bounds (`fitBounds`)
 * with `maxZoom` as the closest zoom.
 */
export type MapFocus = (Point & { zoom: number }) | { bounds: Bounds; maxZoom: number };
