import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { PLACE_KIND_LABEL } from "@workspace/db/label";
import { Badge } from "@workspace/ui/components/badge";
import { Button, buttonVariants } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { BadgeCheck, ChevronRight, MapPin, MapPinPlus, Navigation, Radio, X } from "lucide-react";
import type * as React from "react";
import { useEffect, useRef, useState } from "react";

import { AreaOccurrenceCard } from "@/components/map/area-occurrence-card";
import { MapSearchBox } from "@/components/map/map-search-box";
import { PlaceMap, type View } from "@/components/map/place-map";
import { filterFromChip, type Chip } from "@/lib/filter-chip";
import type { MapSearchResult, PlaceSearchResult } from "@/lib/map-search";
import { mapSelection, type SummaryContent } from "@/lib/map-selection";
import { INITIAL_CENTER } from "@/lib/map/config";
import type { MapFocus } from "@/lib/map/focus";
import { useTheme } from "@/lib/map/use-map-theme";
import { orpc } from "@/lib/orpc";
import type { Outputs } from "@/lib/orpc";
import { directionsLink } from "@/lib/place";
import { useVerifiedOnly } from "@/lib/verified-only";

import mapCss from "maplibre-gl/dist/maplibre-gl.css?url";

export const Route = createFileRoute("/peta")({
  head: () => ({
    meta: [{ title: "Peta · Masjid Connect" }],
    links: [{ rel: "stylesheet", href: mapCss }],
  }),
  component: MapPage,
});

// Chips filter Lectures (highlighted pins and the sheet's list); "Terverifikasi" also
// hides Proposed Places.
const FILTER: { id: Chip; label: string; icon?: React.ReactNode }[] = [
  { id: "verified", label: "Terverifikasi", icon: <BadgeCheck /> },
  { id: "today", label: "Hari ini" },
  { id: "women", label: "Khusus muslimah" },
  { id: "evening", label: "Malam" },
  { id: "live", label: "Live", icon: <Radio /> },
];

type PlacePin = Outputs["map"]["places"]["places"][number];
const NO_PLACE: PlacePin[] = [];
const NO_CLUSTER: Outputs["map"]["places"]["clusters"] = [];

const EMPTY_VIEW: View = {
  bounds: { west: 0, south: 0, east: 1, north: 1 },
  zoom: 0,
};

function MapPage() {
  const theme = useTheme();
  const [view, setView] = useState<View | null>(null);
  // The visible center (above the sheet), the starting point for the "Usulkan Tempat" pin.
  const [center, setCenter] = useState<{ lng: number; lat: number } | null>(null);
  const [otherFilters, setFilter] = useState<Set<Chip>>(() => new Set(["today"]));
  const [verifiedOnly, setVerifiedOnly] = useVerifiedOnly();
  const filter = new Set(otherFilters);
  if (verifiedOnly) filter.add("verified");
  const chip = filterFromChip(filter);
  const changeFilter = (id: Chip, active: boolean) => {
    if (id === "verified") return setVerifiedOnly(active);
    setFilter((old) => {
      const next = new Set(old);
      if (active) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const { data, isError } = useQuery(
    orpc.map.places.queryOptions({
      input: {
        ...(view ?? EMPTY_VIEW),
        filter:
          chip.filter || chip.today
            ? { ...chip.filter, ...(chip.today ? { today: true } : {}) }
            : undefined,
      },
      enabled: view !== null,
      placeholderData: keepPreviousData,
    }),
  );
  const area = useQuery(
    orpc.occurrence.inArea.queryOptions({
      input: {
        bounds: (view ?? EMPTY_VIEW).bounds,
        today: chip.today,
        filter: chip.filter,
      },
      enabled: view !== null,
      placeholderData: keepPreviousData,
    }),
  );
  const places = data?.places ?? NO_PLACE;
  const clusters = data?.clusters ?? NO_CLUSTER;

  // The summary is stored on selection, so it stays even when the pin leaves the screen.
  const [selected, setSelected] = useState<SummaryContent | null>(null);
  const select = (id: string | null) =>
    setSelected(id ? (places.find((place) => place.id === id) ?? null) : null);

  // Search results: a Place opens like a tapped pin (even if its pin isn't loaded yet), an
  // address only moves the map. Filter chips are left alone.
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const selectResult = (result: MapSearchResult) => {
    const choice = mapSelection(result);
    setFocus(choice.focus);
    setSelected(choice.summary);
  };

  const sheet = useRef<HTMLElement>(null);
  const [sheetHeight, setSheetHeight] = useState(0);
  useEffect(() => {
    const el = sheet.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setSheetHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <main className="bg-background fixed inset-0 overflow-hidden">
      <PlaceMap
        theme={theme}
        places={places}
        clusters={clusters}
        selected={selected?.id ?? null}
        bottomSpace={sheetHeight}
        focus={focus}
        onViewChange={setView}
        onCenterChange={setCenter}
        onSelect={select}
      />

      {/* Above the sheet (z-20), so a long result list isn't covered by it. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-30 px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <MapSearchBox
          center={center ?? INITIAL_CENTER}
          onSelect={selectResult}
          placeLabel={labelStatus}
          className="pointer-events-auto mb-2 sm:max-w-md"
        />
        <div className="pointer-events-auto -mx-4 flex [scrollbar-width:none] gap-1.5 overflow-x-auto px-4 pb-1">
          {FILTER.map((f) => {
            const active = filter.has(f.id);
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={active}
                onClick={() => changeFilter(f.id, !active)}
                className={cn(
                  "shadow-soft inline-flex h-9 shrink-0 items-center gap-1 rounded-full border px-3.5 text-[13px] font-semibold whitespace-nowrap transition-colors [&>svg]:size-3.5",
                  active
                    ? "bg-primary text-primary-foreground border-transparent"
                    : "bg-card text-foreground border-border",
                )}
              >
                {"icon" in f ? f.icon : null}
                {f.label}
              </button>
            );
          })}
        </div>
        {isError ? (
          <p className="bg-card text-destructive shadow-soft pointer-events-auto mt-2 w-fit rounded-full px-3 py-1.5 text-xs font-semibold">
            Gagal memuat Tempat
          </p>
        ) : null}
      </div>

      <section
        ref={sheet}
        aria-label={selected ? "Ringkasan Tempat" : "Daftar di area ini"}
        className="bg-background absolute inset-x-0 bottom-0 z-20 mx-auto max-w-lg rounded-t-[26px] pb-24 shadow-[0_-6px_20px_rgb(0_0_0/0.12)]"
      >
        <div aria-hidden className="bg-border mx-auto mt-2 mb-1 h-1 w-10 rounded-full" />
        {selected ? (
          <PlaceSummary place={selected} onClose={() => setSelected(null)} />
        ) : (
          <div className="pt-1.5">
            <div className="flex items-baseline justify-between px-4">
              <h2 className="text-[15px] font-extrabold tracking-tight">
                {area.data
                  ? `${area.data.count} kajian ${chip.today ? "hari ini" : "7 hari ke depan"}`
                  : chip.today
                    ? "Kajian hari ini"
                    : "Kajian 7 hari ke depan"}
              </h2>
              <span className="text-muted-foreground text-xs font-semibold">
                {area.isPending ? "Memuat…" : "di area ini"}
              </span>
            </div>
            {area.isError ? (
              <p className="text-destructive px-4 pt-1 text-sm">Gagal memuat kajian di area ini.</p>
            ) : area.data && !area.data.occurrences.length ? (
              <p className="text-muted-foreground px-4 pt-1 text-sm">
                Belum ada kajian yang cocok di area ini. Geser atau perkecil peta.
              </p>
            ) : null}
            {area.data?.occurrences.length ? (
              <ul className="flex [scrollbar-width:none] gap-2.5 overflow-x-auto px-4 pt-3 pb-1">
                {area.data.occurrences.map((occurrence) => (
                  <li
                    key={`${occurrence.lecture.id}:${occurrence.occurrence.date}`}
                    className="flex shrink-0"
                  >
                    <AreaOccurrenceCard item={occurrence} showDate={!chip.today} />
                  </li>
                ))}
              </ul>
            ) : null}
            <ProposePlace center={center} zoom={view?.zoom ?? null} />
          </div>
        )}
      </section>
    </main>
  );
}

/** Prompt to propose a new Place, starting from the center of the map in view. */
function ProposePlace({
  center,
  zoom,
}: {
  center: { lng: number; lat: number } | null;
  zoom: number | null;
}) {
  return (
    <div className="flex items-center justify-between gap-2 px-4 pt-3">
      <p className="text-muted-foreground text-[13px]">Tempat kajian belum ada di peta?</p>
      <Link
        to="/tempat/usulkan"
        search={center && zoom !== null ? { ...center, zoom: Math.round(zoom) } : {}}
        className={buttonVariants({ variant: "soft", size: "sm" })}
      >
        <MapPinPlus />
        Usulkan Tempat
      </Link>
    </div>
  );
}

function StatusBadge({ status }: { status: "proposed" | "verified" }) {
  return status === "verified" ? (
    <Badge variant="verified">
      <BadgeCheck />
      Terverifikasi
    </Badge>
  ) : (
    <Badge variant="proposed">Belum terverifikasi</Badge>
  );
}

/** Place result label in the Map search box: the status, not "Sudah ada di peta". */
function labelStatus(place: PlaceSearchResult) {
  return <StatusBadge status={place.status} />;
}

function PlaceSummary({ place, onClose }: { place: SummaryContent; onClose: () => void }) {
  const route = directionsLink(place.location).googleMaps;
  return (
    <div className="px-4 pt-1.5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge>{PLACE_KIND_LABEL[place.kind]}</Badge>
          <StatusBadge status={place.status} />
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Tutup" onClick={onClose}>
          <X />
        </Button>
      </div>
      <h2 className="mt-1.5 text-lg leading-snug font-extrabold tracking-tight">{place.name}</h2>
      {place.address ? (
        <p className="text-muted-foreground mt-1 flex gap-1 text-sm">
          <MapPin className="mt-0.5 size-4 shrink-0" />
          {place.address}
        </p>
      ) : null}
      <div className="mt-3 flex gap-2">
        <Link
          to="/tempat/$id"
          params={{ id: place.id }}
          className={buttonVariants({ variant: "default", size: "sm" })}
        >
          Lihat jadwal
          <ChevronRight />
        </Link>
        <a
          href={route}
          target="_blank"
          rel="noreferrer"
          className={buttonVariants({ variant: "soft", size: "sm" })}
        >
          <Navigation />
          Rute
        </a>
      </div>
    </div>
  );
}
