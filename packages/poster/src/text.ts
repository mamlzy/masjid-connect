/**
 * Tidies OCR text: uniform quotes/apostrophes ('), collapsed spaces. Case is kept,
 * because Speaker names are recognised by their capital letters.
 * Lines stay separated by `\n` so labelled fields ("Tema: …") can still be read per line.
 */
export function tidy(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’‘`´ʼʻ′]/g, "'")
    .replace(/[“”″]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n */g, "\n");
}

/** Word boundaries that also treat an apostrophe as part of the word (Jum'at, Isya'). */
export const START = String.raw`(?<![\p{L}\p{N}'])`;
export const END = String.raw`(?![\p{L}\p{N}])`;
