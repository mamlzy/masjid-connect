/**
 * Reads WebP files without a decoder: checks the RIFF container and takes the image size
 * from the bitstream header. The server does not trust the client's file type and name.
 */

export interface InfoWebp {
  width: number;
  height: number;
}

const ascii = (b: Uint8Array, at: number) =>
  String.fromCharCode(b[at]!, b[at + 1]!, b[at + 2]!, b[at + 3]!);
const u16 = (b: Uint8Array, at: number) => b[at]! | (b[at + 1]! << 8);
const u24 = (b: Uint8Array, at: number) => u16(b, at) | (b[at + 2]! << 16);
const u32 = (b: Uint8Array, at: number) => (u24(b, at) | (b[at + 3]! << 24)) >>> 0;

interface Chunk {
  fourcc: string;
  /** Start offset of the chunk header (fourcc). */
  start: number;
  /** Start offset of the chunk content. */
  content: number;
  length: number;
}

/** The RIFF chunks, or null if the container is not a complete WebP. */
function readChunk(b: Uint8Array): Chunk[] | null {
  if (b.length < 20 || ascii(b, 0) !== "RIFF" || ascii(b, 8) !== "WEBP") return null;
  if (u32(b, 4) + 8 !== b.length) return null;
  const chunks: Chunk[] = [];
  let i = 12;
  while (i < b.length) {
    if (i + 8 > b.length) return null;
    const length = u32(b, i + 4);
    const end = i + 8 + length;
    if (end > b.length) return null;
    chunks.push({ fourcc: ascii(b, i), start: i, content: i + 8, length });
    i = end + (length % 2);
  }
  return chunks;
}

function imageSize(b: Uint8Array, chunks: Chunk[]): InfoWebp | null {
  const first = chunks[0];
  if (!first) return null;
  const { fourcc, content, length } = first;
  if (fourcc === "VP8X" && length >= 10) {
    return { width: u24(b, content + 4) + 1, height: u24(b, content + 7) + 1 };
  }
  if (fourcc === "VP8 " && length >= 10) {
    // 3-byte frame tag, then start code 9d 01 2a, then 14-bit width and height.
    if (b[content + 3] !== 0x9d || b[content + 4] !== 0x01 || b[content + 5] !== 0x2a) return null;
    return { width: u16(b, content + 6) & 0x3fff, height: u16(b, content + 8) & 0x3fff };
  }
  if (fourcc === "VP8L" && length >= 5) {
    if (b[content] !== 0x2f) return null;
    const bits = u32(b, content + 1);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  return null;
}

/** Metadata chunks to strip: EXIF (including GPS location) and XMP. */
const METADATA = new Set(["EXIF", "XMP "]);
/** VP8X flag bits marking the presence of EXIF and XMP chunks. */
const FLAG_EXIF = 0x08;
const FLAG_XMP = 0x04;

/**
 * Reads a WebP and strips its metadata. Returns the image size and the file content
 * without EXIF/XMP chunks, or null if the file is not a valid WebP.
 */
export function cleanWebp(b: Uint8Array): (InfoWebp & { content: Uint8Array }) | null {
  const chunks = readChunk(b);
  const size = chunks && imageSize(b, chunks);
  if (!chunks || !size) return null;

  const remaining = chunks.filter((c) => !METADATA.has(c.fourcc));
  const sections = remaining.map((c) => b.slice(c.start, c.content + c.length + (c.length % 2)));
  const total = 12 + sections.reduce((n, x) => n + x.length, 0);
  const content = new Uint8Array(total);
  content.set(b.subarray(0, 12));
  new DataView(content.buffer).setUint32(4, total - 8, true);
  let i = 12;
  for (const x of sections) {
    if (ascii(x, 0) === "VP8X") x[8] = x[8]! & ~(FLAG_EXIF | FLAG_XMP);
    content.set(x, i);
    i += x.length;
  }
  return { ...size, content };
}
