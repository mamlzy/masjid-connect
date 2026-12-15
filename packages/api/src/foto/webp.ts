/**
 * Membaca berkas WebP tanpa dekoder: periksa wadah RIFF, ambil ukuran gambar dari
 * header bitstream. Server tidak percaya tipe dan nama berkas dari klien.
 */

export interface InfoWebp {
  lebar: number;
  tinggi: number;
}

const ascii = (b: Uint8Array, at: number) =>
  String.fromCharCode(b[at]!, b[at + 1]!, b[at + 2]!, b[at + 3]!);
const u16 = (b: Uint8Array, at: number) => b[at]! | (b[at + 1]! << 8);
const u24 = (b: Uint8Array, at: number) => u16(b, at) | (b[at + 2]! << 16);
const u32 = (b: Uint8Array, at: number) => (u24(b, at) | (b[at + 3]! << 24)) >>> 0;

interface Chunk {
  fourcc: string;
  /** Posisi awal header chunk (fourcc). */
  mulai: number;
  /** Posisi awal isi chunk. */
  isi: number;
  panjang: number;
}

/** Daftar chunk RIFF, atau null bila wadahnya bukan WebP yang utuh. */
function bacaChunk(b: Uint8Array): Chunk[] | null {
  if (b.length < 20 || ascii(b, 0) !== "RIFF" || ascii(b, 8) !== "WEBP") return null;
  if (u32(b, 4) + 8 !== b.length) return null;
  const chunk: Chunk[] = [];
  let i = 12;
  while (i < b.length) {
    if (i + 8 > b.length) return null;
    const panjang = u32(b, i + 4);
    const akhir = i + 8 + panjang;
    if (akhir > b.length) return null;
    chunk.push({ fourcc: ascii(b, i), mulai: i, isi: i + 8, panjang });
    i = akhir + (panjang % 2);
  }
  return chunk;
}

function ukuranGambar(b: Uint8Array, chunk: Chunk[]): InfoWebp | null {
  const pertama = chunk[0];
  if (!pertama) return null;
  const { fourcc, isi, panjang } = pertama;
  if (fourcc === "VP8X" && panjang >= 10) {
    return { lebar: u24(b, isi + 4) + 1, tinggi: u24(b, isi + 7) + 1 };
  }
  if (fourcc === "VP8 " && panjang >= 10) {
    // Frame tag 3 byte, lalu kode awal 9d 01 2a, lalu lebar dan tinggi 14 bit.
    if (b[isi + 3] !== 0x9d || b[isi + 4] !== 0x01 || b[isi + 5] !== 0x2a) return null;
    return { lebar: u16(b, isi + 6) & 0x3fff, tinggi: u16(b, isi + 8) & 0x3fff };
  }
  if (fourcc === "VP8L" && panjang >= 5) {
    if (b[isi] !== 0x2f) return null;
    const bits = u32(b, isi + 1);
    return { lebar: (bits & 0x3fff) + 1, tinggi: ((bits >>> 14) & 0x3fff) + 1 };
  }
  return null;
}

/** Chunk metadata yang dibuang: EXIF (termasuk lokasi GPS) dan XMP. */
const METADATA = new Set(["EXIF", "XMP "]);
/** Bit di flag VP8X yang menandai adanya chunk EXIF dan XMP. */
const FLAG_EXIF = 0x08;
const FLAG_XMP = 0x04;

/**
 * Baca WebP dan buang metadatanya. Mengembalikan ukuran gambar dan isi berkas tanpa
 * chunk EXIF/XMP, atau null bila berkas ini bukan WebP yang sah.
 */
export function bersihkanWebp(b: Uint8Array): (InfoWebp & { isi: Uint8Array }) | null {
  const chunk = bacaChunk(b);
  const ukuran = chunk && ukuranGambar(b, chunk);
  if (!chunk || !ukuran) return null;

  const sisa = chunk.filter((c) => !METADATA.has(c.fourcc));
  const bagian = sisa.map((c) => b.slice(c.mulai, c.isi + c.panjang + (c.panjang % 2)));
  const total = 12 + bagian.reduce((n, x) => n + x.length, 0);
  const isi = new Uint8Array(total);
  isi.set(b.subarray(0, 12));
  new DataView(isi.buffer).setUint32(4, total - 8, true);
  let i = 12;
  for (const x of bagian) {
    if (ascii(x, 0) === "VP8X") x[8] = x[8]! & ~(FLAG_EXIF | FLAG_XMP);
    isi.set(x, i);
    i += x.length;
  }
  return { ...ukuran, isi };
}
