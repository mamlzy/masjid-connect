import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { KartuOg } from "@workspace/api";

/** Menggambar kartu preview share menjadi PNG. */
export type CardImage = (card: KartuOg) => Promise<Uint8Array>;

/**
 * Naikkan bila tampilan kartu berubah, agar semua gambar lama dibuat ulang.
 * Ikut di nama berkas cache, bersama `versi` isi kartu dari router.
 */
export const OG_DESIGN = "1";

export type OgKind = "lecture" | "place";

/**
 * Gambar preview share (Open Graph) dengan cache di disk VPS. Satu berkas per Kajian
 * atau Tempat, dinamai menurut versi isinya: begitu datanya berubah, versi berganti,
 * gambar dibuat ulang, dan berkas lama dihapus.
 */
export class OgImage {
  readonly #inProgress = new Map<string, Promise<Uint8Array<ArrayBuffer>>>();

  constructor(
    private readonly dir: string,
    private readonly image: CardImage = defaultCardImage,
  ) {}

  get(
    kind: OgKind,
    id: string,
    og: { version: string; card: KartuOg },
  ): Promise<Uint8Array<ArrayBuffer>> {
    const name = `${id}-${og.version}-d${OG_DESIGN}.png`;
    const key = `${kind}/${name}`;
    // Permintaan serentak untuk gambar yang sama cukup digambar sekali.
    const running = this.#inProgress.get(key);
    if (running) return running;
    const promise = this.#get(join(this.dir, kind), id, name, og.card).finally(() =>
      this.#inProgress.delete(key),
    );
    this.#inProgress.set(key, promise);
    return promise;
  }

  async #get(folder: string, id: string, name: string, card: KartuOg) {
    const path = join(folder, name);
    try {
      return new Uint8Array(await readFile(path));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }

    const png = new Uint8Array(await this.image(card));
    await mkdir(folder, { recursive: true });
    // Tulis ke berkas sementara lalu rename: pembaca tidak pernah melihat berkas setengah jadi.
    const temporary = `${path}.${process.pid}.tmp`;
    await writeFile(temporary, png);
    await rename(temporary, path);
    for (const old of await readdir(folder)) {
      if (old.startsWith(`${id}-`) && old !== name) await rm(join(folder, old), { force: true });
    }
    return png;
  }
}

// Renderer sungguhan dimuat saat pertama dipakai: satori + resvg cukup berat.
const defaultCardImage: CardImage = async (card) => (await import("./kartu.ts")).cardImage(card);
