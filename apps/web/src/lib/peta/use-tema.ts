import { useSyncExternalStore } from "react";

import type { Theme } from "./config.ts";

/**
 * Tema yang sedang tampil: kelas `light`/`dark` pada <html> (pilihan di Profil)
 * menang atas pengaturan sistem, sama seperti token di globals.css.
 */
export function useTheme(): Theme {
  return useSyncExternalStore(subscription, readTheme, () => "light");
}

function readTheme(): Theme {
  const html = document.documentElement.classList;
  if (html.contains("dark")) return "dark";
  if (html.contains("light")) return "light";
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function subscription(notify: () => void) {
  const media = matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", notify);
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => {
    media.removeEventListener("change", notify);
    observer.disconnect();
  };
}
