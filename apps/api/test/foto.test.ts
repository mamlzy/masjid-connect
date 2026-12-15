import { readFileSync } from "node:fs";

import { tempat } from "@workspace/db";
import { describe, expect, it } from "vitest";

import { API_URL, useServer } from "./support/server.ts";

const KECIL = readFileSync(
  new URL("../../../packages/api/test/fixtures/foto/kecil.webp", import.meta.url),
);

describe("Foto Jamaah lewat HTTP", () => {
  const s = useServer();

  async function tanamTempat() {
    const [t] = await s.db
      .insert(tempat)
      .values({
        jenis: "masjid",
        nama: "Masjid Contoh",
        lokasi: { x: 106.8313, y: -6.1702 },
        zonaWaktu: "WIB",
        status: "terverifikasi",
      })
      .returning();
    return t!;
  }

  it("unggahan multipart tersimpan di disk dan disajikan sebagai file statis", async () => {
    const t = await tanamTempat();
    const { cookie } = await s.masuk({ email: "a@contoh.test", name: "Abdullah" });

    const foto = await s.client(cookie).foto.unggah({
      tempatId: t.id,
      berkas: new File([KECIL], "foto.webp", { type: "image/webp" }),
    });

    expect(foto.url.startsWith(`${API_URL}/foto/`)).toBe(true);
    const res = await s.app.request(foto.url);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/webp");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array(KECIL));
  });

  it("menolak permintaan unggah yang terlalu besar sebelum dibaca", async () => {
    for (const jalur of ["/rpc/foto/unggah", "/rpc/foto/usulkanPemateri"]) {
      const res = await s.app.request(jalur, {
        method: "POST",
        headers: { "content-type": "multipart/form-data; boundary=x", "content-length": "5000000" },
        body: "--x--",
      });
      expect(res.status).toBe(413);
    }
  });

  it("tidak menyajikan berkas di luar folder foto", async () => {
    const res = await s.app.request("/foto/..%2F..%2Fpackage.json");
    expect(res.status).toBe(404);
  });
});
