import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { KartuOg } from "@workspace/api";

/** Menggambar kartu preview share menjadi PNG. */
export type GambarKartu = (kartu: KartuOg) => Promise<Uint8Array>;

/**
 * Naikkan bila tampilan kartu berubah, agar semua gambar lama dibuat ulang.
 * Ikut di nama berkas cache, bersama `versi` isi kartu dari router.
 */
export const DESAIN_OG = "1";

export type JenisOg = "kajian" | "tempat";

/**
 * Gambar preview share (Open Graph) dengan cache di disk VPS. Satu berkas per Kajian
 * atau Tempat, dinamai menurut versi isinya: begitu datanya berubah, versi berganti,
 * gambar dibuat ulang, dan berkas lama dihapus.
 */
export class GambarOg {
  readonly #sedangDibuat = new Map<string, Promise<Uint8Array<ArrayBuffer>>>();

  constructor(
    private readonly dir: string,
    private readonly gambar: GambarKartu = gambarKartuDefault,
  ) {}

  ambil(
    jenis: JenisOg,
    id: string,
    og: { versi: string; kartu: KartuOg },
  ): Promise<Uint8Array<ArrayBuffer>> {
    const nama = `${id}-${og.versi}-d${DESAIN_OG}.png`;
    const kunci = `${jenis}/${nama}`;
    // Permintaan serentak untuk gambar yang sama cukup digambar sekali.
    const berjalan = this.#sedangDibuat.get(kunci);
    if (berjalan) return berjalan;
    const janji = this.#ambil(join(this.dir, jenis), id, nama, og.kartu).finally(() =>
      this.#sedangDibuat.delete(kunci),
    );
    this.#sedangDibuat.set(kunci, janji);
    return janji;
  }

  async #ambil(folder: string, id: string, nama: string, kartu: KartuOg) {
    const path = join(folder, nama);
    try {
      return new Uint8Array(await readFile(path));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }

    const png = new Uint8Array(await this.gambar(kartu));
    await mkdir(folder, { recursive: true });
    // Tulis ke berkas sementara lalu rename: pembaca tidak pernah melihat berkas setengah jadi.
    const sementara = `${path}.${process.pid}.tmp`;
    await writeFile(sementara, png);
    await rename(sementara, path);
    for (const lama of await readdir(folder)) {
      if (lama.startsWith(`${id}-`) && lama !== nama) await rm(join(folder, lama), { force: true });
    }
    return png;
  }
}

// Renderer sungguhan dimuat saat pertama dipakai: satori + resvg cukup berat.
const gambarKartuDefault: GambarKartu = async (kartu) =>
  (await import("./kartu.ts")).gambarKartu(kartu);
