import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, HeadContent, Scripts } from "@tanstack/react-router";
import type * as React from "react";

import { AppBottomNav } from "@/components/app-bottom-nav";

import appCss from "@workspace/ui/globals.css?url";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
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
    ],
  }),
  notFoundComponent: () => (
    <main className="mx-auto max-w-lg px-4 pt-16">
      <h1 className="text-2xl font-extrabold">Halaman tidak ditemukan</h1>
    </main>
  ),
  shellComponent: RootDocument,
});

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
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
