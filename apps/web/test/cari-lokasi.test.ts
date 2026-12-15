import { describe, expect, it } from "vitest";

import { barisKeduaTempat, kueriCari } from "../src/lib/cari-lokasi.ts";

describe("barisKeduaTempat: baris kedua hasil Tempat", () => {
  it("memakai alamat bila ada", () => {
    expect(barisKeduaTempat({ jenis: "masjid", alamat: "Jl. Taman Wijaya Kusuma" }, 1234)).toBe(
      "Jl. Taman Wijaya Kusuma",
    );
  });

  it.each([
    ["masjid", null, 1234, "Masjid · 1,2 km"],
    ["musholla", "  ", 350, "Musholla · 350 m"],
    ["ruang_terbuka", null, 15_400, "Ruang Terbuka · 15 km"],
  ] as const)("tanpa alamat: Jenis · jarak (%s, %j, %i m)", (jenis, alamat, jarak, baris) => {
    expect(barisKeduaTempat({ jenis, alamat }, jarak)).toBe(baris);
  });
});

describe("kueriCari: teks dan tengah peta untuk kunci cache", () => {
  it("belum mencari sebelum 3 karakter (setelah trim)", () => {
    expect(kueriCari("  al ", { lat: -6.1702, lng: 106.8313 })).toBeNull();
  });

  it("teks di-trim dan tengah peta dibulatkan 2 desimal, supaya geser sedikit tidak memicu request", () => {
    expect(kueriCari("  istiqlal ", { lat: -6.17024, lng: 106.83139 })).toEqual({
      q: "istiqlal",
      tengah: { lat: -6.17, lng: 106.83 },
    });
    expect(kueriCari("istiqlal", { lat: -6.1749, lng: 106.8251 })).toEqual(
      kueriCari("istiqlal", { lat: -6.1702, lng: 106.8313 }),
    );
  });
});
