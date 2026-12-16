import { REPORT_REASON_LABEL } from "@workspace/db/label";

import type { Outputs } from "@/lib/orpc";

export type GaleriTempat = Outputs["foto"]["tempat"];
export type FotoJamaah = GaleriTempat["jamaah"][number];
export type FotoArsip = GaleriTempat["arsip"][number];

/** Sisi terpanjang setelah dikompres. */
export const SISI_MAKS = 1600;
/** Target ukuran berkas; server menolak di atas 1 MB. */
export const TARGET_BYTE = 300_000;
const KUALITAS = [0.82, 0.72, 0.6, 0.5];

type Kanvas = OffscreenCanvas | HTMLCanvasElement;

function buatKanvas(lebar: number, tinggi: number): Kanvas {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(lebar, tinggi);
  const c = document.createElement("canvas");
  c.width = lebar;
  c.height = tinggi;
  return c;
}

function keBlob(c: Kanvas, quality: number): Promise<Blob | null> {
  if ("convertToBlob" in c) return c.convertToBlob({ type: "image/webp", quality });
  return new Promise((selesai) => c.toBlob(selesai, "image/webp", quality));
}

/**
 * Safari tidak bisa membuat WebP dari kanvas (diam-diam menghasilkan PNG). Untuk itu
 * dipakai encoder WebP WASM yang baru dimuat saat dibutuhkan.
 */
async function webpWasm(c: Kanvas, quality: number): Promise<Blob> {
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
export async function kompresFoto(berkas: File): Promise<File> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(berkas, { imageOrientation: "from-image" });
  } catch {
    throw new Error("Berkas ini bukan foto yang bisa dibuka");
  }
  const skala = Math.min(1, SISI_MAKS / Math.max(bmp.width, bmp.height));
  const c = buatKanvas(Math.round(bmp.width * skala), Math.round(bmp.height * skala));
  const ctx = c.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();

  let hasil: Blob | null = null;
  for (const q of KUALITAS) {
    const blob = await keBlob(c, q);
    hasil = blob?.type === "image/webp" ? blob : await webpWasm(c, q);
    if (hasil.size <= TARGET_BYTE) break;
  }
  const nama = berkas.name.replace(/\.[^.]*$/, "") || "foto";
  return new File([hasil!], `${nama}.webp`, { type: "image/webp" });
}

/** "© Pembuat · Lisensi" untuk Foto Arsip. */
export function atribusiArsip(f: Pick<FotoArsip, "pembuat" | "lisensi">): string {
  return (
    [f.pembuat ? `© ${f.pembuat}` : null, f.lisensi].filter(Boolean).join(" · ") ||
    "Wikimedia Commons"
  );
}

export const ALASAN_LAPORAN = [
  { nilai: "inappropriate", label: REPORT_REASON_LABEL.inappropriate },
  { nilai: "spam", label: REPORT_REASON_LABEL.spam },
] as const;
