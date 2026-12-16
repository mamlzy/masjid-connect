import { readFileSync } from "node:fs";

import { places } from "@workspace/db";
import { describe, expect, it } from "vitest";

import { API_URL, useServer } from "./support/server.ts";

const SMALL = readFileSync(
  new URL("../../../packages/api/test/fixtures/photos/small.webp", import.meta.url),
);

describe("Foto Jamaah lewat HTTP", () => {
  const s = useServer();

  async function seedPlace() {
    const [t] = await s.db
      .insert(places)
      .values({
        kind: "mosque",
        name: "Masjid Contoh",
        location: { x: 106.8313, y: -6.1702 },
        timeZone: "WIB",
        status: "verified",
      })
      .returning();
    return t!;
  }

  it("unggahan multipart tersimpan di disk dan disajikan sebagai file statis", async () => {
    const t = await seedPlace();
    const { cookie } = await s.signIn({ email: "a@contoh.test", name: "Abdullah" });

    const photo = await s.client(cookie).photo.upload({
      placeId: t.id,
      file: new File([SMALL], "foto.webp", { type: "image/webp" }),
    });

    expect(photo.url.startsWith(`${API_URL}/photos/`)).toBe(true);
    const res = await s.app.request(photo.url);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/webp");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array(SMALL));
  });

  it("menolak permintaan unggah yang terlalu besar sebelum dibaca", async () => {
    for (const path of ["/rpc/photo/upload", "/rpc/photo/proposeSpeaker"]) {
      const res = await s.app.request(path, {
        method: "POST",
        headers: { "content-type": "multipart/form-data; boundary=x", "content-length": "5000000" },
        body: "--x--",
      });
      expect(res.status).toBe(413);
    }
  });

  it("tidak menyajikan berkas di luar folder foto", async () => {
    const res = await s.app.request("/photos/..%2F..%2Fpackage.json");
    expect(res.status).toBe(404);
  });
});
