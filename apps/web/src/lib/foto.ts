import { REPORT_REASON_LABEL } from "@workspace/db/label";

import type { Outputs } from "@/lib/orpc";

export type PlaceGallery = Outputs["photo"]["place"];
export type CommunityPhoto = PlaceGallery["community"][number];
export type ArchivePhoto = PlaceGallery["archive"][number];

/** Sisi terpanjang setelah dikompres. */
export const MAX_SIDE = 1600;
/** Target ukuran berkas; server menolak di atas 1 MB. */
export const TARGET_BYTE = 300_000;
const QUALITY = [0.82, 0.72, 0.6, 0.5];

type Canvas = OffscreenCanvas | HTMLCanvasElement;

function createCanvas(width: number, height: number): Canvas {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height);
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}

function toBlob(c: Canvas, quality: number): Promise<Blob | null> {
  if ("convertToBlob" in c) return c.convertToBlob({ type: "image/webp", quality });
  return new Promise((done) => c.toBlob(done, "image/webp", quality));
}

/**
 * Safari tidak bisa membuat WebP dari kanvas (diam-diam menghasilkan PNG). Untuk itu
 * dipakai encoder WebP WASM yang baru dimuat saat dibutuhkan.
 */
async function webpWasm(c: Canvas, quality: number): Promise<Blob> {
  const { default: encode } = await import("@jsquash/webp/encode");
  const ctx = c.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  const data = ctx.getImageData(0, 0, c.width, c.height);
  return new Blob([await encode(data, { quality: Math.round(quality * 100) })], {
    type: "image/webp",
  });
}

/**
 * Kompres foto di perangkat: putar sesuai EXIF, kecilkan sisi terpanjang ke ±1600 px,
 * lalu simpan sebagai WebP ±300 KB. Menggambar ulang lewat kanvas membuang semua
 * metadata EXIF, termasuk lokasi GPS.
 */
export async function compressPhoto(file: File): Promise<File> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("Berkas ini bukan foto yang bisa dibuka");
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const c = createCanvas(Math.round(bmp.width * scale), Math.round(bmp.height * scale));
  const ctx = c.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();

  let result: Blob | null = null;
  for (const q of QUALITY) {
    const blob = await toBlob(c, q);
    result = blob?.type === "image/webp" ? blob : await webpWasm(c, q);
    if (result.size <= TARGET_BYTE) break;
  }
  const name = file.name.replace(/\.[^.]*$/, "") || "foto";
  return new File([result!], `${name}.webp`, { type: "image/webp" });
}

/** "© Pembuat · Lisensi" untuk Foto Arsip. */
export function archiveAttribution(f: Pick<ArchivePhoto, "author" | "license">): string {
  return (
    [f.author ? `© ${f.author}` : null, f.license].filter(Boolean).join(" · ") ||
    "Wikimedia Commons"
  );
}

export const REPORT_REASONS = [
  { value: "inappropriate", label: REPORT_REASON_LABEL.inappropriate },
  { value: "spam", label: REPORT_REASON_LABEL.spam },
] as const;
