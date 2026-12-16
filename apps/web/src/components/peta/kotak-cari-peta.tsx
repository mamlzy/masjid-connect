import { keepPreviousData, queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "@workspace/ui/lib/utils";
import { LoaderCircle, MapPin, Search, X } from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import {
  placeSecondLine,
  DEBOUNCE_MS,
  mergeResults,
  searchQuery,
  type MapSearchResult,
  type PlaceSearchResult,
} from "@/lib/cari-peta";
import { orpc } from "@/lib/orpc";
import { GEOCODER_URL } from "@/lib/peta/config";
import type { Point } from "@/lib/peta/fokus";
import { searchAddresses, type AddressResult } from "@/lib/photon";
import { distanceMeters } from "@/lib/tempat";
import { useDebounce } from "@/lib/use-debounce";

type Query = NonNullable<ReturnType<typeof searchQuery>>;

/** Hasil untuk teks dan tengah yang sama dipakai ulang selama ini. */
const SAVE_MS = 60 * 60_000;

const placeOptions = (query: Query) =>
  orpc.search.place.queryOptions({ input: query, staleTime: SAVE_MS, retry: 1 });

/** Pencarian alamat mati bila `VITE_GEOCODER_URL` dikosongkan. */
const ADDRESS_ENABLED = GEOCODER_URL.trim() !== "";

// Photon dipanggil langsung dari browser (ADR 0001). Tanpa retry: error atau 429 langsung
// ditampilkan, supaya Photon publik yang sedang membatasi tidak dibanjiri ulangan.
const addressOptions = (query: Query) =>
  queryOptions({
    queryKey: ["photon", GEOCODER_URL, query],
    queryFn: ({ signal }) => searchAddresses(GEOCODER_URL, query, signal),
    staleTime: SAVE_MS,
    retry: false,
  });

const noResults = () => [];

const sameQuery = (a: Query | null, b: Query | null) =>
  a !== null &&
  b !== null &&
  a.q === b.q &&
  a.center.lat === b.center.lat &&
  a.center.lng === b.center.lng;

const resultName = (h: MapSearchResult) => (h.kind === "place" ? h.place.name : h.address.name);
const resultKey = (h: MapSearchResult) => {
  if (h.kind === "place") return `tempat-${h.place.id}`;
  const { osm, point } = h.address;
  return osm ? `osm-${osm.type}-${osm.id}` : `titik-${point.lat},${point.lng}`;
};

interface Props {
  /** Tengah peta yang sedang dilihat: hasil di dekatnya didahulukan. */
  center: Point;
  /** Dipanggil saat Pengguna memilih hasil. Halaman yang menjalankan aksinya (terbang, pilih). */
  onSelect: (result: MapSearchResult) => void;
  /** Label kanan hasil Tempat. Default "Sudah ada di peta" (Usulkan Tempat). */
  placeLabel?: (place: PlaceSearchResult) => ReactNode;
  className?: string;
}

/**
 * Kotak pencarian Tempat dan alamat yang melayang di atas peta (combobox + listbox). Bukan `<form>`:
 * Enter memilih hasil yang disorot dan tidak pernah mengirim formulir di sekitarnya.
 */
export function MapSearchBox({ center, onSelect, placeLabel, className }: Props) {
  const queryClient = useQueryClient();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [open, setIsOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  // Enter yang menunggu hasil; dibatalkan bila teks berubah lagi.
  const pendingEnter = useRef(0);

  const pending = useDebounce(text, DEBOUNCE_MS);
  const query = searchQuery(pending, center);
  // Tempat dan alamat dicari paralel; masing-masing punya cache dan error sendiri.
  const place = useQuery({
    ...placeOptions(query ?? { q: "", center }),
    enabled: open && query !== null,
    placeholderData: keepPreviousData,
  });
  const address = useQuery({
    ...addressOptions(query ?? { q: "", center }),
    enabled: ADDRESS_ENABLED && open && query !== null,
    placeholderData: keepPreviousData,
  });

  const ready = searchQuery(text, center) !== null;
  const list = ready && query ? mergeResults(place.data ?? [], address.data ?? []) : [];
  const index = Math.min(highlight, list.length - 1);
  const loading = open && ready && (place.isFetching || address.isFetching || pending !== text);
  const showList = open && ready && (list.length > 0 || !loading);

  const changeText = (next: string) => {
    pendingEnter.current++;
    setText(next);
    setHighlight(0);
    setIsOpen(true);
  };

  const select = (result: MapSearchResult) => {
    pendingEnter.current++;
    setText(resultName(result));
    setIsOpen(false);
    setHighlight(0);
    input.current?.blur();
    onSelect(result);
  };

  const enter = async () => {
    const now = searchQuery(text, center);
    if (!now) return;
    // Hasil di layar sudah untuk teks ini (bukan sisa teks sebelumnya): pilih yang disorot.
    const resultsOnScreen = list[Math.max(index, 0)];
    const current =
      sameQuery(query, now) &&
      place.isSuccess &&
      !place.isPlaceholderData &&
      !address.isPlaceholderData;
    if (current && resultsOnScreen) {
      select(resultsOnScreen);
      return;
    }
    // Debounce belum selesai (atau hasil belum lengkap): cari sekarang, lalu pilih yang teratas.
    // Tempat selalu di atas alamat, jadi Photon hanya ditunggu bila tidak ada Tempat yang cocok.
    const id = ++pendingEnter.current;
    const addressPromise: Promise<AddressResult[]> = ADDRESS_ENABLED
      ? queryClient.fetchQuery(addressOptions(now)).catch(noResults)
      : Promise.resolve([]);
    const placeResults = await queryClient.fetchQuery(placeOptions(now)).catch(noResults);
    const topmost = mergeResults(placeResults, placeResults.length ? [] : await addressPromise)[0];
    if (id === pendingEnter.current && topmost) select(topmost);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case "Enter":
        // Jangan pernah mengirim formulir di sekitarnya (Usulkan Tempat).
        e.preventDefault();
        void enter();
        break;
      case "ArrowDown":
      case "ArrowUp": {
        e.preventDefault();
        if (!open) return setIsOpen(true);
        if (!list.length) return;
        const step = e.key === "ArrowDown" ? 1 : -1;
        setHighlight((Math.max(index, 0) + step + list.length) % list.length);
        break;
      }
      case "Escape":
        if (open) {
          e.preventDefault();
          setIsOpen(false);
        }
        break;
    }
  };

  const optionId = (i: number) => `${listId}-${i}`;

  return (
    <search className={cn("relative", className)}>
      <div className="bg-card shadow-soft focus-within:ring-primary/40 flex items-center gap-2 rounded-full border pr-1 pl-3.5 focus-within:ring-2">
        {loading ? (
          <LoaderCircle
            aria-hidden
            className="text-muted-foreground size-4.5 shrink-0 animate-spin"
          />
        ) : (
          <Search aria-hidden className="text-muted-foreground size-4.5 shrink-0" />
        )}
        <input
          ref={input}
          type="text"
          role="combobox"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          aria-label="Cari Tempat atau alamat di peta"
          aria-autocomplete="list"
          aria-expanded={showList}
          aria-controls={listId}
          aria-activedescendant={showList && index >= 0 ? optionId(index) : undefined}
          placeholder="Cari masjid, jalan, atau perumahan…"
          value={text}
          onChange={(e) => changeText(e.target.value)}
          onFocus={() => setIsOpen(true)}
          onBlur={() => setIsOpen(false)}
          onKeyDown={onKeyDown}
          className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent py-2.5 text-[15px] font-medium outline-none"
        />
        {text ? (
          <button
            type="button"
            aria-label="Kosongkan pencarian"
            onClick={() => {
              changeText("");
              input.current?.focus();
            }}
            className="text-muted-foreground grid size-8 shrink-0 place-items-center rounded-full"
          >
            <X className="size-4" />
          </button>
        ) : null}
      </div>

      <ul
        id={listId}
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role, jsx-a11y/prefer-tag-over-role -- pola combobox ARIA, <datalist> tidak bisa ditata
        role="listbox"
        aria-label="Hasil pencarian"
        hidden={!showList}
        // Ketukan pada daftar tidak boleh memindah fokus (blur menutup daftar).
        onMouseDown={(e) => e.preventDefault()}
        className={cn(
          "bg-card shadow-soft absolute inset-x-0 top-full z-30 mt-1.5 max-h-[min(22rem,60svh)] overflow-y-auto rounded-2xl border py-1 transition-opacity",
          loading && "opacity-70",
        )}
      >
        {list.length === 0 ? (
          <li role="presentation" className="text-muted-foreground px-4 py-3 text-sm">
            {place.isError
              ? "Pencarian gagal. Coba lagi."
              : ADDRESS_ENABLED && !address.isError
                ? "Tidak ada hasil yang cocok."
                : "Tidak ada Tempat yang cocok."}
          </li>
        ) : (
          list.map((result, i) => (
            // Pola combobox ARIA: keyboard ditangani input (aria-activedescendant), jadi opsi
            // cukup <li role="option"> yang bisa diketuk.
            // oxlint-disable-next-line jsx-a11y/click-events-have-key-events
            <li
              key={resultKey(result)}
              id={optionId(i)}
              // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role, jsx-a11y/prefer-tag-over-role
              role="option"
              aria-selected={i === index}
              onClick={() => select(result)}
              onMouseMove={() => i !== index && setHighlight(i)}
              className={cn(
                "flex cursor-pointer items-center gap-3 px-3.5 py-2.5",
                i === index && "bg-muted",
              )}
            >
              {result.kind === "place" ? (
                <PlaceRow
                  place={result.place}
                  distance={distanceMeters(center, result.place.location)}
                  label={placeLabel ? placeLabel(result.place) : <AlreadyExistsLabel />}
                />
              ) : (
                <AddressRow address={result.address} />
              )}
            </li>
          ))
        )}
        {ADDRESS_ENABLED && address.isError ? (
          <li role="presentation" className="text-muted-foreground px-4 py-2 text-xs">
            Pencarian alamat sedang tidak tersedia
          </li>
        ) : null}
      </ul>
    </search>
  );
}

function PlaceRow({
  place,
  distance,
  label,
}: {
  place: PlaceSearchResult;
  distance: number;
  label: ReactNode;
}) {
  return (
    <>
      <MapPin aria-hidden className="text-primary fill-primary-soft size-5 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold">{place.name}</span>
        <span className="text-muted-foreground block truncate text-xs">
          {placeSecondLine(place, distance)}
        </span>
      </span>
      {label}
    </>
  );
}

function AddressRow({ address }: { address: AddressResult }) {
  return (
    <>
      <MapPin aria-hidden className="text-muted-foreground size-5 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold">{address.name}</span>
        {address.address ? (
          <span className="text-muted-foreground block truncate text-xs">{address.address}</span>
        ) : null}
      </span>
    </>
  );
}

function AlreadyExistsLabel() {
  return (
    <span className="bg-primary-soft text-primary-ink shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold">
      Sudah ada di peta
    </span>
  );
}
