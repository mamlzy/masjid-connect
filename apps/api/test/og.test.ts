import { readdir } from "node:fs/promises";

import type { KartuOg } from "@workspace/api";
import { lectures, places, type Db } from "@workspace/db";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { API_URL, useServer } from "./support/server.ts";

async function seed(db: Db, title = "Tafsir Juz 'Amma") {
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
      title,
      status: "verified",
    })
    .returning();
  return { place: t!, lecture: k! };
}

/** Lebar dan tinggi dari header IHDR berkas PNG. */
function pngSize(bytes: Uint8Array) {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  expect(Array.from(bytes.subarray(0, 8))).toEqual(signature);
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

describe("gambar preview share (renderer sungguhan)", () => {
  const s = useServer();

  it("Kajian dan Tempat mendapat PNG 1200x630 yang cukup kecil untuk WhatsApp", async () => {
    const { place: t, lecture: k } = await seed(s.db);

    for (const path of [`/og/lecture/${k.id}.png`, `/og/place/${t.id}.png`]) {
      const res = await s.app.request(`${API_URL}${path}`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/png");
      const bytes = new Uint8Array(await res.arrayBuffer());
      expect(pngSize(bytes)).toEqual({ width: 1200, height: 630 });
      expect(bytes.length).toBeLessThan(300_000);
    }
  });
});

describe("cache gambar preview di disk", () => {
  const drawn: KartuOg[] = [];
  // Renderer palsu: "gambar"-nya adalah judul kartu, agar isinya bisa diperiksa.
  const s = useServer({}, undefined, async (card) => {
    drawn.push(card);
    return new TextEncoder().encode(card.title);
  });
  const get = (path: string) => s.app.request(`${API_URL}${path}`);

  it("gambar dibuat sekali, lalu diambil dari cache sampai data Kajian berubah", async () => {
    drawn.length = 0;
    const { lecture: k } = await seed(s.db, "Tafsir Juz 'Amma");
    const path = `/og/lecture/${k.id}.png`;

    expect(await (await get(path)).text()).toBe("Tafsir Juz 'Amma");
    expect(await (await get(path)).text()).toBe("Tafsir Juz 'Amma");
    expect(drawn).toHaveLength(1);

    await s.db.update(lectures).set({ title: "Tafsir Al-Mulk" }).where(eq(lectures.id, k.id));

    expect(await (await get(path)).text()).toBe("Tafsir Al-Mulk");
    expect(await (await get(path)).text()).toBe("Tafsir Al-Mulk");
    expect(drawn.map((card) => card.title)).toEqual(["Tafsir Juz 'Amma", "Tafsir Al-Mulk"]);
    // Berkas lama dibuang: satu berkas per Kajian.
    expect(await readdir(`${s.ogDir}/lecture`)).toHaveLength(1);
  });

  it("URL dengan versi terkini boleh di-cache lama oleh peramban dan WhatsApp", async () => {
    const { lecture: k } = await seed(s.db);
    const { og } = await s.client().share.lecture({ id: k.id });

    const current = await get(`/og/lecture/${k.id}.png?v=${og.version}`);
    expect(current.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    const withoutVersion = await get(`/og/lecture/${k.id}.png`);
    expect(withoutVersion.headers.get("cache-control")).toBe("public, max-age=600");
  });

  it.each([
    "/og/lecture/00000000-0000-4000-8000-000000000000.png",
    "/og/place/00000000-0000-4000-8000-000000000000.png",
    "/og/lecture/not-a-uuid.png",
    "/og/pemateri/00000000-0000-4000-8000-000000000000.png",
  ])("%s: 404", async (path) => {
    expect((await get(path)).status).toBe(404);
  });
});
