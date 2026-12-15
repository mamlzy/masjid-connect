import { useSyncExternalStore } from "react";

import type { Tema } from "./config.ts";

/**
 * Tema yang sedang tampil: kelas `light`/`dark` pada <html> (pilihan di Profil)
 * menang atas pengaturan sistem, sama seperti token di globals.css.
 */
export function useTema(): Tema {
  return useSyncExternalStore(langganan, bacaTema, () => "terang");
}

function bacaTema(): Tema {
  const html = document.documentElement.classList;
  if (html.contains("dark")) return "gelap";
  if (html.contains("light")) return "terang";
  return matchMedia("(prefers-color-scheme: dark)").matches ? "gelap" : "terang";
}

function langganan(beritahu: () => void) {
  const media = matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", beritahu);
  const pengamat = new MutationObserver(beritahu);
  pengamat.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => {
    media.removeEventListener("change", beritahu);
    pengamat.disconnect();
  };
}
