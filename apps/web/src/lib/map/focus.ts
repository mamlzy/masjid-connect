/** Satu titik di peta, dalam derajat. */
export interface Point {
  lat: number;
  lng: number;
}

/** Batas area di peta, dalam derajat. Sama bentuknya dengan `Pandangan.batas`. */
export interface Bounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** Zoom paling dekat saat peta menyesuaikan ke batas area (misal bangunan kecil). */
export const MAX_BOUNDS_ZOOM = 18;

/**
 * Tujuan kamera `PetaTempat`: terbang ke titik + zoom, atau menyesuaikan ke batas area
 * (`fitBounds`) dengan zoom paling dekat `zoomMaks`.
 */
export type MapFocus = (Point & { zoom: number }) | { bounds: Bounds; maxZoom: number };
