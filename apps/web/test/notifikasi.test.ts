import { describe, expect, it } from "vitest";

import { kesiapanPush } from "../src/lib/kesiapan-push.ts";
import { pesanPush } from "../src/sw/pesan-push.ts";

describe("pesanPush: isi push dari API menjadi notifikasi", () => {
  it("memakai judul, isi, tag, dan path tujuan", () => {
    expect(
      pesanPush(
        JSON.stringify({
          title: "Libur: Tafsir",
          body: "Sesi Rabu libur.",
          url: "/kajian/1",
          tag: "p:1",
        }),
      ),
    ).toEqual({
      title: "Libur: Tafsir",
      options: {
        body: "Sesi Rabu libur.",
        tag: "p:1",
        icon: "/icons/icon-192.png",
        badge: "/icons/icon-192.png",
        data: { url: "/kajian/1" },
      },
    });
  });

  it.each([
    ["situs lain", "https://jahat.test/x"],
    ["protocol-relative", "//jahat.test/x"],
    ["bukan path", "javascript:alert(1)"],
  ])("tujuan %s diganti Beranda", (_, url) => {
    expect(pesanPush(JSON.stringify({ title: "x", body: "y", url })).options.data.url).toBe("/");
  });

  it("isi rusak tetap menampilkan notifikasi umum", () => {
    expect(pesanPush("bukan json")).toMatchObject({
      title: "Masjid Connect",
      options: { body: "", data: { url: "/" } },
    });
    expect(pesanPush(undefined).title).toBe("Masjid Connect");
  });
});

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const IPAD_DESKTOP_MODE =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

describe("kesiapanPush: bisa berlangganan push di perangkat ini?", () => {
  const dukung = { maxTouchPoints: 0, standalone: false, adaPush: true };

  it("iPhone yang belum memasang web ke homescreen diminta memasangnya dulu", () => {
    expect(kesiapanPush({ ...dukung, userAgent: IPHONE, maxTouchPoints: 5, adaPush: false })).toBe(
      "pasang_dulu",
    );
    expect(
      kesiapanPush({ ...dukung, userAgent: IPAD_DESKTOP_MODE, maxTouchPoints: 5, adaPush: false }),
    ).toBe("pasang_dulu");
  });

  it("iPhone dengan web terpasang bisa", () => {
    expect(
      kesiapanPush({ ...dukung, userAgent: IPHONE, maxTouchPoints: 5, standalone: true }),
    ).toBe("siap");
  });

  it("Android/desktop dengan Push API bisa; tanpa Push API tidak didukung", () => {
    expect(kesiapanPush({ ...dukung, userAgent: ANDROID })).toBe("siap");
    expect(kesiapanPush({ ...dukung, userAgent: IPAD_DESKTOP_MODE })).toBe("siap");
    expect(kesiapanPush({ ...dukung, userAgent: ANDROID, adaPush: false })).toBe("tidak_didukung");
  });
});
