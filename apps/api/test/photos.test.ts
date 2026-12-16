import { readFileSync } from "node:fs";

import { places } from "@workspace/db";
import { describe, expect, it } from "vitest";

import { API_URL, useServer } from "./support/server.ts";

const SMALL = readFileSync(
  new URL("../../../packages/api/test/fixtures/photos/small.webp", import.meta.url),
);

describe("Community Photos over HTTP", () => {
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

  it("a multipart upload is stored on disk and served as a static file", async () => {
    const place = await seedPlace();
    const { cookie } = await s.signIn({ email: "a@contoh.test", name: "Abdullah" });

    const photo = await s.client(cookie).photo.upload({
      placeId: place.id,
      file: new File([SMALL], "foto.webp", { type: "image/webp" }),
    });

    expect(photo.url.startsWith(`${API_URL}/photos/`)).toBe(true);
    const res = await s.app.request(photo.url);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/webp");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array(SMALL));
  });

  it("rejects an oversized upload request before reading it", async () => {
    for (const path of ["/rpc/photo/upload", "/rpc/photo/proposeSpeaker"]) {
      const res = await s.app.request(path, {
        method: "POST",
        headers: { "content-type": "multipart/form-data; boundary=x", "content-length": "5000000" },
        body: "--x--",
      });
      expect(res.status).toBe(413);
    }
  });

  it("does not serve files outside the photo folder", async () => {
    const res = await s.app.request("/photos/..%2F..%2Fpackage.json");
    expect(res.status).toBe(404);
  });
});
