import { describe, expect, it } from "vitest";

import { kelasTemaAwal, KUNCI_TEMA, SKRIP_TEMA } from "../src/lib/tema.ts";

/** Jalankan skrip <head> dengan <html> dan localStorage tiruan; hasilnya kelas <html>. */
function jalankan(kelasAwal: string, tersimpan: string | null): string {
  const kelas = new Set(kelasAwal.split(" ").filter(Boolean));
  const document = {
    documentElement: {
      get className() {
        return [...kelas].join(" ");
      },
      classList: { add: (k: string) => kelas.add(k) },
    },
  };
  const localStorage = {
    getItem: (k: string) => (k === KUNCI_TEMA ? tersimpan : null),
  };
  new Function("document", "localStorage", SKRIP_TEMA)(document, localStorage);
  return [...kelas].join(" ");
}

describe("tema tersimpan untuk halaman tanpa sesi (shell Kajianku offline)", () => {
  it("menerapkan tema paksa yang tersimpan bila server tidak memaksa tema", () => {
    expect(kelasTemaAwal("", "gelap")).toBe("dark");
    expect(kelasTemaAwal("", "terang")).toBe("light");
    expect(kelasTemaAwal("", "sistem")).toBeNull();
    expect(kelasTemaAwal("", null)).toBeNull();
  });

  it("tema dari sesi server tetap menang", () => {
    expect(kelasTemaAwal("light", "gelap")).toBeNull();
    expect(kelasTemaAwal("dark", "terang")).toBeNull();
  });

  it("skrip <head> memasang kelasnya sebelum halaman tampil", () => {
    expect(jalankan("", "gelap")).toBe("dark");
    expect(jalankan("light", "gelap")).toBe("light");
    expect(jalankan("", null)).toBe("");
  });

  it("skrip tidak gagal bila localStorage tidak bisa dibaca", () => {
    const document = { documentElement: { className: "", classList: { add: () => {} } } };
    const localStorage = {
      getItem: () => {
        throw new Error("diblokir");
      },
    };
    expect(() =>
      new Function("document", "localStorage", SKRIP_TEMA)(document, localStorage),
    ).not.toThrow();
  });
});
