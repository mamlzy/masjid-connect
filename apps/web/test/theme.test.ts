import { describe, expect, it } from "vitest";

import { initialThemeClass, THEME_KEY, THEME_SCRIPT } from "../src/lib/theme.ts";

/** Run the <head> script with a fake <html> and localStorage; returns the <html> classes. */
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

describe("stored theme for pages without a session (offline My Lectures shell)", () => {
  it("applies the stored forced theme when the server doesn't force one", () => {
    expect(initialThemeClass("", "dark")).toBe("dark");
    expect(initialThemeClass("", "light")).toBe("light");
    expect(initialThemeClass("", "system")).toBeNull();
    expect(initialThemeClass("", null)).toBeNull();
  });

  it("the server session's theme still wins", () => {
    expect(initialThemeClass("light", "dark")).toBeNull();
    expect(initialThemeClass("dark", "light")).toBeNull();
  });

  it("the <head> script sets its class before the page renders", () => {
    expect(run("", "dark")).toBe("dark");
    expect(run("light", "dark")).toBe("light");
    expect(run("", null)).toBe("");
  });

  it("the script doesn't fail when localStorage can't be read", () => {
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
