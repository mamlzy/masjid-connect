import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";

import { MINIMUM_ZOOM } from "@/components/proposal/place-form";
import { ProposePlace } from "@/components/proposal/propose-place";
import { SignInFirst } from "@/components/proposal/sign-in-first";
import { orpc } from "@/lib/orpc";

import mapCss from "maplibre-gl/dist/maplibre-gl.css?url";

interface SearchToPropose {
  lat?: number;
  lng?: number;
  zoom?: number;
}

const number = (x: unknown) => {
  const n = typeof x === "string" ? Number(x) : x;
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
};

export const Route = createFileRoute("/tempat/usulkan")({
  validateSearch: (search: Record<string, unknown>): SearchToPropose => ({
    lat: number(search.lat),
    lng: number(search.lng),
    zoom: number(search.zoom),
  }),
  head: () => ({
    meta: [{ title: "Usulkan Tempat · Masjid Connect" }],
    links: [{ rel: "stylesheet", href: mapCss }],
  }),
  component: ProposePlacePage,
});

function ProposePlacePage() {
  const { data: me, isPending } = useQuery(orpc.profile.me.queryOptions());
  const search = Route.useSearch();
  const returnTo = `/tempat/usulkan${search.lat !== undefined && search.lng !== undefined ? `?lat=${search.lat}&lng=${search.lng}&zoom=${search.zoom ?? MINIMUM_ZOOM}` : ""}`;

  return (
    <main className="mx-auto max-w-lg px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <header className="mb-4 flex items-center gap-3">
        <Link
          to="/peta"
          aria-label="Kembali ke Peta"
          className="bg-card shadow-soft grid size-9 shrink-0 place-items-center rounded-full"
        >
          <ChevronLeft className="size-5" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold tracking-tight">Usulkan Tempat</h1>
          <p className="text-muted-foreground truncate text-[13px]">
            Aula, gedung, atau masjid yang belum ada di peta
          </p>
        </div>
      </header>
      {isPending ? (
        <p className="text-muted-foreground">Memuat…</p>
      ) : me ? (
        <ProposePlace start={search} isAdmin={me.role === "admin"} />
      ) : (
        <SignInFirst message="Masuk dulu untuk mengusulkan Tempat." returnTo={returnTo} />
      )}
    </main>
  );
}
