import { useSyncExternalStore } from "react";

import type { Theme } from "./config.ts";

/**
 * The theme on screen: the `light`/`dark` class on <html> (chosen in Profile) wins over
 * the system setting, same as the tokens in globals.css.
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
