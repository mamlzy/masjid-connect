import { describe, expect, it } from "vitest";

import { initialThemeClass, THEME_KEY, THEME_SCRIPT } from "../src/lib/theme.ts";

/** Jalankan skrip <head> dengan <html> dan localStorage tiruan; hasilnya kelas <html>. */
function run(initialClass: string, stored: string | null): string {
  const className = new Set(initialClass.split(" ").filter(Boolean));
  const document = {
    documentElement: {
      get className() {
        return [...className].join(" ");
      },
      classList: { add: (k: string) => className.add(k) },
    },
  };
  const localStorage = {
    getItem: (k: string) => (k === THEME_KEY ? stored : null),
  };
  new Function("document", "localStorage", THEME_SCRIPT)(document, localStorage);
  return [...className].join(" ");
}

describe("tema tersimpan untuk halaman tanpa sesi (shell Kajianku offline)", () => {
  it("menerapkan tema paksa yang tersimpan bila server tidak memaksa tema", () => {
    expect(initialThemeClass("", "dark")).toBe("dark");
    expect(initialThemeClass("", "light")).toBe("light");
    expect(initialThemeClass("", "system")).toBeNull();
    expect(initialThemeClass("", null)).toBeNull();
  });

  it("tema dari sesi server tetap menang", () => {
    expect(initialThemeClass("light", "dark")).toBeNull();
    expect(initialThemeClass("dark", "light")).toBeNull();
  });

  it("skrip <head> memasang kelasnya sebelum halaman tampil", () => {
    expect(run("", "dark")).toBe("dark");
    expect(run("light", "dark")).toBe("light");
    expect(run("", null)).toBe("");
  });

  it("skrip tidak gagal bila localStorage tidak bisa dibaca", () => {
    const document = { documentElement: { className: "", classList: { add: () => {} } } };
    const localStorage = {
      getItem: () => {
        throw new Error("diblokir");
      },
    };
    expect(() =>
      new Function("document", "localStorage", THEME_SCRIPT)(document, localStorage),
    ).not.toThrow();
  });
});
