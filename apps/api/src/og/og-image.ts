import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { OgCard } from "@workspace/api";

/** Renders a share preview card to PNG. */
export type CardImage = (card: OgCard) => Promise<Uint8Array>;

/**
 * Bump when the card design changes, so every old image is regenerated.
 * Part of the cache file name, together with the card content `version` from the router.
 */
export const OG_DESIGN = "1";

export type OgKind = "lecture" | "place";

/**
 * Share preview images (Open Graph), cached on the VPS disk. One file per Lecture or
 * Place, named after its content version: once the data changes, the version changes,
 * the image is regenerated, and the old file is deleted.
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
    og: { version: string; card: OgCard },
  ): Promise<Uint8Array<ArrayBuffer>> {
    const name = `${id}-${og.version}-d${OG_DESIGN}.png`;
    const key = `${kind}/${name}`;
    // Concurrent requests for the same image only render it once.
    const running = this.#inProgress.get(key);
    if (running) return running;
    const promise = this.#get(join(this.dir, kind), id, name, og.card).finally(() =>
      this.#inProgress.delete(key),
    );
    this.#inProgress.set(key, promise);
    return promise;
  }

  async #get(folder: string, id: string, name: string, card: OgCard) {
    const path = join(folder, name);
    try {
      return new Uint8Array(await readFile(path));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }

    const png = new Uint8Array(await this.image(card));
    await mkdir(folder, { recursive: true });
    // Write to a temporary file then rename: readers never see a half-written file.
    const temporary = `${path}.${process.pid}.tmp`;
    await writeFile(temporary, png);
    await rename(temporary, path);
    for (const old of await readdir(folder)) {
      if (old.startsWith(`${id}-`) && old !== name) await rm(join(folder, old), { force: true });
    }
    return png;
  }
}

// The real renderer is loaded on first use: satori + resvg are fairly heavy.
const defaultCardImage: CardImage = async (card) => (await import("./card.ts")).cardImage(card);
