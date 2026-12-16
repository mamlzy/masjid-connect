import { useQuery, type QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, HeadContent, Scripts } from "@tanstack/react-router";
import type * as React from "react";
import { useEffect } from "react";

import { AppBottomNav } from "@/components/app-bottom-nav";
import { orpc } from "@/lib/orpc";
import { usePwa } from "@/lib/pwa";
import { themeClass, saveTheme, THEME_SCRIPT } from "@/lib/theme";

import appCss from "@workspace/ui/globals.css?url";

const myOccurrences = orpc.profile.me.queryOptions();

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // The session (or null) is needed on every page: the shell applies its theme.
  // An unreachable API must not take the whole site down, so errors are swallowed.
  loader: ({ context }) => context.queryClient.ensureQueryData(myOccurrences).catch(() => null),
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "color-scheme", content: "light dark" },
      { name: "theme-color", content: "#1E9E5A", media: "(prefers-color-scheme: light)" },
      { name: "theme-color", content: "#0E1512", media: "(prefers-color-scheme: dark)" },
      { title: "Masjid Connect" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.json" },
      { rel: "icon", href: "/icons/icon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png" },
    ],
    // Stored theme for pages without a session (the offline My Lectures shell), before render.
    scripts: [{ children: THEME_SCRIPT }],
  }),
  notFoundComponent: () => (
    <main className="mx-auto max-w-lg px-4 pt-16">
      <h1 className="text-2xl font-extrabold">Halaman tidak ditemukan</h1>
    </main>
  ),
  shellComponent: RootDocument,
});

function RootDocument({ children }: { children: React.ReactNode }) {
  const { data: me } = useQuery(myOccurrences);
  usePwa(me?.id);
  // Saved only when the session is known; cleared on logout (Profile page). A class the
  // script set from an older saved value is synced to the session's theme.
  const theme = me?.theme;
  useEffect(() => {
    if (!theme) return;
    saveTheme(theme);
    const html = document.documentElement;
    const className = themeClass(theme);
    html.classList.remove("light", "dark");
    if (className) html.classList.add(className);
  }, [theme]);
  return (
    // The theme script may add a class before hydration.
    <html lang="id" className={themeClass(me?.theme)} suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <div className="min-h-svh pb-24">{children}</div>
        <AppBottomNav />
        <Scripts />
      </body>
    </html>
  );
}
