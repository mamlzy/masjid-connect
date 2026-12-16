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
 * The User's forced theme, stored on the device so pages without a session use it too:
 * the service worker stores the offline My Lectures shell without cookies (the anonymous
 * version), so the server can't give it the theme class.
 */
export const THEME_KEY = "mc:theme";

export function saveTheme(theme: Theme | null) {
  try {
    if (theme) localStorage.setItem(THEME_KEY, theme);
    else localStorage.removeItem(THEME_KEY);
  } catch {
    // Storage blocked: the offline page uses the system theme.
  }
}

/**
 * Theme class the <head> script sets on page load, or null. The server's class (online
 * session) always wins. Must be self-contained: it is used through `toString()`.
 */
export function initialThemeClass(htmlClass: string, stored: string | null): string | null {
  if (/(^|\s)(light|dark)(\s|$)/.test(htmlClass)) return null;
  if (stored === "light") return "light";
  if (stored === "dark") return "dark";
  return null;
}

/** Inline <head> script: applies the stored theme before the page renders. */
export const THEME_SCRIPT = `try{var k=(${initialThemeClass.toString()})(document.documentElement.className,localStorage.getItem(${JSON.stringify(THEME_KEY)}));if(k)document.documentElement.classList.add(k)}catch(e){}`;
