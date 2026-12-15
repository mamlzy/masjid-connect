import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, normalize } from "node:path";

import type { PhotoStorage } from "@workspace/api";

/** PhotoStorage on the VPS disk. Files are served statically under `baseUrl`. */
export class DiskPhotoStorage implements PhotoStorage {
  constructor(
    private readonly dir: string,
    private readonly baseUrl: string,
  ) {}

  #path(key: string): string {
    const safe = normalize(key).replace(/^(\.\.[/\\])+/, "");
    return join(this.dir, safe);
  }

  async put(key: string, body: Uint8Array): Promise<void> {
    const path = this.#path(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, body);
  }

  async delete(key: string): Promise<void> {
    await rm(this.#path(key), { force: true });
  }

  publicUrl(key: string): string {
    return `${this.baseUrl}/${key}`;
  }
}
