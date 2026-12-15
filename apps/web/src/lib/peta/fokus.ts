/** Satu titik di peta, dalam derajat. */
export interface Titik {
  lat: number;
  lng: number;
}

/** Batas area di peta, dalam derajat. Sama bentuknya dengan `Pandangan.batas`. */
export interface Batas {
  barat: number;
  selatan: number;
  timur: number;
  utara: number;
}

/** Zoom paling dekat saat peta menyesuaikan ke batas area (misal bangunan kecil). */
export const ZOOM_MAKS_BATAS = 18;

/**
 * Tujuan kamera `PetaTempat`: terbang ke titik + zoom, atau menyesuaikan ke batas area
 * (`fitBounds`) dengan zoom paling dekat `zoomMaks`.
 */
export type FokusPeta = (Titik & { zoom: number }) | { batas: Batas; zoomMaks: number };
