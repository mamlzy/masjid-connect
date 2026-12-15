import type { HasilPoster } from "@workspace/poster";

import type { Outputs } from "@/lib/orpc";
import type { IsianKajian, PemateriIsian } from "@/lib/usulan-kajian";

/** Pemateri yang dikenal pembaca poster: hasil `pemateri.cari`. */
export type PemateriCari = Outputs["pemateri"]["cari"][number];

/** Bagian form yang bisa diisi dari poster dan ditandai "Periksa" bila kurang yakin. */
export type KolomPoster = "judul" | "pola" | "waktu" | "pemateri" | "tema" | "audiens" | "linkLive";

/** Kolom poster yang ikut berubah saat Pengguna mengubah bagian isian ini. */
export const KOLOM_POSTER_DARI_ISIAN: Partial<Record<keyof IsianKajian, KolomPoster>> = {
  judul: "judul",
  jenisPola: "pola",
  hariMingguan: "pola",
  hariBulanan: "pola",
  pekanKe: "pola",
  tanggal: "pola",
  jenisWaktu: "waktu",
  jam: "waktu",
  sholat: "waktu",
  pemateri: "pemateri",
  tema: "tema",
  audiens: "audiens",
  linkLive: "linkLive",
};

let urut = 0;

/**
 * Menimpa isian dengan kolom yang terbaca dari poster. Kolom yang tidak terbaca dibiarkan.
 * `ragu` = kolom yang perlu ditandai "Periksa"; `terisi` = kolom yang terisi.
 */
export function isiDariPoster(
  isian: IsianKajian,
  hasil: HasilPoster<PemateriCari>,
): { isian: IsianKajian; terisi: KolomPoster[]; ragu: KolomPoster[] } {
  const baru = { ...isian };
  const terisi: KolomPoster[] = [];
  const ragu: KolomPoster[] = [];
  const catat = (kolom: KolomPoster, yakin: boolean) => {
    terisi.push(kolom);
    if (!yakin) ragu.push(kolom);
  };

  if (hasil.judul) {
    baru.judul = hasil.judul.nilai;
    catat("judul", hasil.judul.yakin);
  }
  if (hasil.pola) {
    const pola = hasil.pola.nilai;
    baru.jenisPola = pola.jenis;
    if (pola.jenis === "mingguan") baru.hariMingguan = pola.hari;
    if (pola.jenis === "bulanan") {
      baru.hariBulanan = pola.hari;
      baru.pekanKe = pola.pekanKe;
    }
    if (pola.jenis === "sekali") baru.tanggal = pola.tanggal;
    catat("pola", hasil.pola.yakin);
  }
  if (hasil.waktu) {
    const waktu = hasil.waktu.nilai;
    baru.jenisWaktu = waktu.jenis;
    if (waktu.jenis === "jam") baru.jam = waktu.jam;
    else baru.sholat = waktu.sholat;
    catat("waktu", hasil.waktu.yakin);
  }
  if (hasil.pemateri.length) {
    baru.pemateri = hasil.pemateri.map(({ nilai }): PemateriIsian => {
      if (nilai.jenis === "ada") {
        const { id, nama, gelar, gender } = nilai.pemateri;
        return { jenis: "ada", id, nama, gelar, gender };
      }
      urut += 1;
      return {
        jenis: "baru",
        kunci: `poster-${urut}`,
        nama: nilai.nama,
        gelar: nilai.gelar,
        alias: "",
        gender: null,
      };
    });
    catat(
      "pemateri",
      hasil.pemateri.every((p) => p.yakin),
    );
  }
  if (hasil.tema) {
    baru.tema = hasil.tema.nilai;
    catat("tema", hasil.tema.yakin);
  }
  if (hasil.audiens) {
    baru.audiens = hasil.audiens.nilai;
    catat("audiens", hasil.audiens.yakin);
  }
  if (hasil.linkLive) {
    baru.linkLive = hasil.linkLive.nilai;
    catat("linkLive", hasil.linkLive.yakin);
  }
  return { isian: baru, terisi, ragu };
}

const SISI_MAKS = 2000;

/** Foto poster diperkecil (≤ 2000 px) dan dibuat abu-abu supaya OCR lebih cepat. */
async function siapkanGambar(berkas: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(berkas);
  const skala = Math.min(1, SISI_MAKS / Math.max(bitmap.width, bitmap.height));
  const kanvas = document.createElement("canvas");
  kanvas.width = Math.round(bitmap.width * skala);
  kanvas.height = Math.round(bitmap.height * skala);
  const ctx = kanvas.getContext("2d")!;
  ctx.filter = "grayscale(1)";
  ctx.drawImage(bitmap, 0, 0, kanvas.width, kanvas.height);
  bitmap.close();
  return kanvas;
}

export interface ProgresOcr {
  tahap: "memuat" | "membaca";
  /** 0–1. */
  progres: number;
}

/**
 * OCR poster sepenuhnya di browser (tesseract.js, bahasa Indonesia). Pustaka dan berkas
 * bahasanya baru dimuat saat dipanggil, jadi tidak ikut bundle awal dan tidak membebani server.
 */
export async function ocrPoster(berkas: Blob, onProgres: (p: ProgresOcr) => void): Promise<string> {
  onProgres({ tahap: "memuat", progres: 0 });
  const [gambar, { createWorker }] = await Promise.all([
    siapkanGambar(berkas),
    import("tesseract.js"),
  ]);
  const worker = await createWorker("ind", undefined, {
    logger: (m: { status: string; progress: number }) =>
      onProgres({
        tahap: m.status === "recognizing text" ? "membaca" : "memuat",
        progres: m.progress,
      }),
  });
  try {
    const { data } = await worker.recognize(gambar);
    return data.text;
  } finally {
    await worker.terminate();
  }
}
