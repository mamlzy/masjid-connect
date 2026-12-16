import type { InferRouterOutputs } from "@orpc/server";
import type { AppRouter } from "@workspace/api";

export type MyProfile = NonNullable<InferRouterOutputs<AppRouter>["profile"]["me"]>;
export type Theme = MyProfile["theme"];

/** Class on <html> that forces a theme; "system" leaves it to prefers-color-scheme. */
export function themeClass(theme: Theme | undefined): string | undefined {
  if (theme === "light") return "light";
  if (theme === "dark") return "dark";
  return undefined;
}

/**
 * Tema paksa Pengguna, disimpan di perangkat supaya halaman tanpa sesi juga memakainya:
 * shell Kajianku offline disimpan service worker tanpa cookie (versi anonim), jadi
 * server tidak bisa memberi kelas temanya.
 */
export const THEME_KEY = "mc:theme";

export function saveTheme(theme: Theme | null) {
  try {
    if (theme) localStorage.setItem(THEME_KEY, theme);
    else localStorage.removeItem(THEME_KEY);
  } catch {
    // Penyimpanan diblokir: halaman offline memakai tema sistem.
  }
}

/**
 * Kelas tema yang dipasang skrip <head> saat halaman dimuat, atau null. Kelas dari server
 * (sesi online) selalu menang. Harus berdiri sendiri: dipakai lewat `toString()`.
 */
export function initialThemeClass(htmlClass: string, stored: string | null): string | null {
  if (/(^|\s)(light|dark)(\s|$)/.test(htmlClass)) return null;
  if (stored === "light") return "light";
  if (stored === "dark") return "dark";
  return null;
}

/** Skrip inline di <head>: pasang tema tersimpan sebelum halaman tampil. */
export const THEME_SCRIPT = `try{var k=(${initialThemeClass.toString()})(document.documentElement.className,localStorage.getItem(${JSON.stringify(THEME_KEY)}));if(k)document.documentElement.classList.add(k)}catch(e){}`;
