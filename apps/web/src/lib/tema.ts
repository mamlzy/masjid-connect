import type { InferRouterOutputs } from "@orpc/server";
import type { AppRouter } from "@workspace/api";

export type ProfilSaya = NonNullable<InferRouterOutputs<AppRouter>["profil"]["saya"]>;
export type Tema = ProfilSaya["tema"];

/** Class on <html> that forces a theme; "sistem" leaves it to prefers-color-scheme. */
export function kelasTema(tema: Tema | undefined): string | undefined {
  if (tema === "terang") return "light";
  if (tema === "gelap") return "dark";
  return undefined;
}

/**
 * Tema paksa Pengguna, disimpan di perangkat supaya halaman tanpa sesi juga memakainya:
 * shell Kajianku offline disimpan service worker tanpa cookie (versi anonim), jadi
 * server tidak bisa memberi kelas temanya.
 */
export const KUNCI_TEMA = "mc:tema";

export function simpanTema(tema: Tema | null) {
  try {
    if (tema) localStorage.setItem(KUNCI_TEMA, tema);
    else localStorage.removeItem(KUNCI_TEMA);
  } catch {
    // Penyimpanan diblokir: halaman offline memakai tema sistem.
  }
}

/**
 * Kelas tema yang dipasang skrip <head> saat halaman dimuat, atau null. Kelas dari server
 * (sesi online) selalu menang. Harus berdiri sendiri: dipakai lewat `toString()`.
 */
export function kelasTemaAwal(kelasHtml: string, tersimpan: string | null): string | null {
  if (/(^|\s)(light|dark)(\s|$)/.test(kelasHtml)) return null;
  if (tersimpan === "terang") return "light";
  if (tersimpan === "gelap") return "dark";
  return null;
}

/** Skrip inline di <head>: pasang tema tersimpan sebelum halaman tampil. */
export const SKRIP_TEMA = `try{var k=(${kelasTemaAwal.toString()})(document.documentElement.className,localStorage.getItem(${JSON.stringify(KUNCI_TEMA)}));if(k)document.documentElement.classList.add(k)}catch(e){}`;
