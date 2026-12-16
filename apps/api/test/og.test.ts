import { readdir } from "node:fs/promises";

import type { KartuOg } from "@workspace/api";
import { lectures, places, type Db } from "@workspace/db";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { API_URL, useServer } from "./support/server.ts";

async function tanam(db: Db, judul = "Tafsir Juz 'Amma") {
  const [t] = await db
    .insert(places)
    .values({
      kind: "mosque",
      name: "Masjid Istiqlal",
      address: "Jl. Taman Wijaya Kusuma, Jakarta",
      location: { x: 106.8313, y: -6.1702 },
      timeZone: "WIB",
      status: "verified",
    })
    .returning();
  const [k] = await db
    .insert(lectures)
    .values({
      placeId: t!.id,
      kind: "recurring",
      pattern: { kind: "weekly", days: ["tuesday", "thursday"] },
      timing: { kind: "fixed", time: "19:30" },
      title: judul,
      status: "verified",
    })
    .returning();
  return { tempat: t!, kajian: k! };
}

/** Lebar dan tinggi dari header IHDR berkas PNG. */
function ukuranPng(bytes: Uint8Array) {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  expect(Array.from(bytes.subarray(0, 8))).toEqual(signature);
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  return { lebar: view.getUint32(16), tinggi: view.getUint32(20) };
}

describe("gambar preview share (renderer sungguhan)", () => {
  const s = useServer();

  it("Kajian dan Tempat mendapat PNG 1200x630 yang cukup kecil untuk WhatsApp", async () => {
    const { tempat: t, kajian: k } = await tanam(s.db);

    for (const path of [`/og/kajian/${k.id}.png`, `/og/tempat/${t.id}.png`]) {
      const res = await s.app.request(`${API_URL}${path}`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/png");
      const bytes = new Uint8Array(await res.arrayBuffer());
      expect(ukuranPng(bytes)).toEqual({ lebar: 1200, tinggi: 630 });
      expect(bytes.length).toBeLessThan(300_000);
    }
  });
});

describe("cache gambar preview di disk", () => {
  const digambar: KartuOg[] = [];
  // Renderer palsu: "gambar"-nya adalah judul kartu, agar isinya bisa diperiksa.
  const s = useServer({}, undefined, async (kartu) => {
    digambar.push(kartu);
    return new TextEncoder().encode(kartu.judul);
  });
  const ambil = (path: string) => s.app.request(`${API_URL}${path}`);

  it("gambar dibuat sekali, lalu diambil dari cache sampai data Kajian berubah", async () => {
    digambar.length = 0;
    const { kajian: k } = await tanam(s.db, "Tafsir Juz 'Amma");
    const path = `/og/kajian/${k.id}.png`;

    expect(await (await ambil(path)).text()).toBe("Tafsir Juz 'Amma");
    expect(await (await ambil(path)).text()).toBe("Tafsir Juz 'Amma");
    expect(digambar).toHaveLength(1);

    await s.db.update(lectures).set({ title: "Tafsir Al-Mulk" }).where(eq(lectures.id, k.id));

    expect(await (await ambil(path)).text()).toBe("Tafsir Al-Mulk");
    expect(await (await ambil(path)).text()).toBe("Tafsir Al-Mulk");
    expect(digambar.map((kartu) => kartu.judul)).toEqual(["Tafsir Juz 'Amma", "Tafsir Al-Mulk"]);
    // Berkas lama dibuang: satu berkas per Kajian.
    expect(await readdir(`${s.ogDir}/kajian`)).toHaveLength(1);
  });

  it("URL dengan versi terkini boleh di-cache lama oleh peramban dan WhatsApp", async () => {
    const { kajian: k } = await tanam(s.db);
    const { og } = await s.client().bagikan.kajian({ id: k.id });

    const terkini = await ambil(`/og/kajian/${k.id}.png?v=${og.versi}`);
    expect(terkini.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    const tanpaVersi = await ambil(`/og/kajian/${k.id}.png`);
    expect(tanpaVersi.headers.get("cache-control")).toBe("public, max-age=600");
  });

  it.each([
    "/og/kajian/00000000-0000-4000-8000-000000000000.png",
    "/og/tempat/00000000-0000-4000-8000-000000000000.png",
    "/og/kajian/bukan-uuid.png",
    "/og/pemateri/00000000-0000-4000-8000-000000000000.png",
  ])("%s: 404", async (path) => {
    expect((await ambil(path)).status).toBe(404);
  });
});
