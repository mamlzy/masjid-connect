/**
 * Merapikan teks hasil OCR: huruf kecil, tanda kutip/apostrof seragam ('), spasi rapat.
 * Baris tetap dipisah `\n` supaya kolom berlabel ("Tema: …") masih bisa dibaca per baris.
 */
export function rapikan(teks: string): string {
  return teks
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’‘`´ʼʻ′]/g, "'")
    .replace(/[“”″]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n */g, "\n");
}

/** Batas kata yang juga menganggap apostrof bagian dari kata (Jum'at, Isya'). */
export const AWAL = String.raw`(?<![\p{L}\p{N}'])`;
export const AKHIR = String.raw`(?![\p{L}\p{N}])`;
