import { useQuery, type QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, HeadContent, Scripts } from "@tanstack/react-router";
import type * as React from "react";
import { useEffect } from "react";

import { AppBottomNav } from "@/components/app-bottom-nav";
import { orpc } from "@/lib/orpc";
import { usePwa } from "@/lib/pwa";
import { kelasTema, simpanTema, SKRIP_TEMA } from "@/lib/tema";

import appCss from "@workspace/ui/globals.css?url";

const sesiSaya = orpc.profil.saya.queryOptions();

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // The session (or null) is needed on every page: the shell applies its tema.
  // An unreachable API must not take the whole site down, so errors are swallowed.
  loader: ({ context }) => context.queryClient.ensureQueryData(sesiSaya).catch(() => null),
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
    // Tema tersimpan untuk halaman tanpa sesi (shell Kajianku offline), sebelum tampil.
    scripts: [{ children: SKRIP_TEMA }],
  }),
  notFoundComponent: () => (
    <main className="mx-auto max-w-lg px-4 pt-16">
      <h1 className="text-2xl font-extrabold">Halaman tidak ditemukan</h1>
    </main>
  ),
  shellComponent: RootDocument,
});

function RootDocument({ children }: { children: React.ReactNode }) {
  const { data: saya } = useQuery(sesiSaya);
  usePwa(saya?.id);
  // Hanya diisi saat sesi diketahui; dihapus saat keluar (halaman profil). Kelas yang
  // dipasang skrip dari simpanan lama disamakan dengan tema sesi.
  const tema = saya?.tema;
  useEffect(() => {
    if (!tema) return;
    simpanTema(tema);
    const html = document.documentElement;
    const kelas = kelasTema(tema);
    html.classList.remove("light", "dark");
    if (kelas) html.classList.add(kelas);
  }, [tema]);
  return (
    // Skrip tema boleh menambah kelas sebelum hydration.
    <html lang="id" className={kelasTema(saya?.tema)} suppressHydrationWarning>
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
