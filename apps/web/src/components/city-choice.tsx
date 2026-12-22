import { CITY_SHORTCUTS } from "@workspace/db/cities";
import { cn } from "@workspace/ui/lib/utils";
import { Search } from "lucide-react";
import { useState } from "react";

import { searchCities, shortCityName, useCityList } from "@/lib/cities";

/**
 * Chooses a kabupaten/kota: chips for the six shortcuts (and the chosen city when it is
 * another one), and a search field over the full list. The search runs in the browser.
 */
export function CityChoice({
  city,
  select,
  className,
}: {
  city: string | null;
  select: (city: string) => void;
  className?: string;
}) {
  const list = useCityList();
  const chosen = list?.find((option) => option.id === city);
  const chips: { id: string; name: string }[] = [...CITY_SHORTCUTS];
  if (list && chosen && !chips.some((chip) => chip.id === chosen.id)) {
    chips.push({ id: chosen.id, name: shortCityName(chosen, list) });
  }

  return (
    <fieldset
      aria-label="Kota atau kabupaten"
      className={cn("m-0 grid min-w-0 gap-2 border-0 p-0", className)}
    >
      <div className="flex flex-wrap gap-1.5">
        {chips.map((chip) => {
          const active = chip.id === city;
          return (
            <button
              key={chip.id}
              type="button"
              aria-pressed={active}
              onClick={() => select(chip.id)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs font-bold",
                active
                  ? "bg-foreground text-background border-transparent"
                  : "bg-card text-foreground border-border",
              )}
            >
              {chip.name}
            </button>
          );
        })}
      </div>
      <CitySearch select={select} />
    </fieldset>
  );
}

function CitySearch({ select }: { select: (city: string) => void }) {
  const list = useCityList();
  const [text, setText] = useState("");
  const results = list ? searchCities(list, text) : [];
  const searching = text.trim().length >= 2;

  const choose = (id: string) => {
    setText("");
    select(id);
  };

  return (
    <div className="bg-card text-foreground border-border focus-within:ring-primary/40 overflow-hidden rounded-xl border focus-within:ring-2">
      <div className="flex items-center gap-2 px-3">
        <Search aria-hidden className="text-muted-foreground size-4 shrink-0" />
        <input
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          aria-label="Cari kota atau kabupaten"
          placeholder="Cari kota atau kabupaten…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (results[0]) choose(results[0].id);
          }}
          // 16px: iOS zooms into smaller fields.
          className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent py-2 text-base outline-none"
        />
      </div>
      <div aria-live="polite">
        {!searching ? null : !list ? (
          <p className="text-muted-foreground border-t px-3 py-2.5 text-sm">Memuat daftar…</p>
        ) : !results.length ? (
          <p className="text-muted-foreground border-t px-3 py-2.5 text-sm">
            Tidak ada kota atau kabupaten yang cocok.
          </p>
        ) : (
          <ul aria-label="Hasil pencarian" className="max-h-60 overflow-y-auto border-t py-1">
            {results.map((result) => (
              <li key={result.id}>
                <button
                  type="button"
                  onClick={() => choose(result.id)}
                  className="hover:bg-muted focus-visible:bg-muted block w-full px-3 py-1.5 text-left outline-none"
                >
                  <span className="block truncate text-sm font-bold">{result.name}</span>
                  <span className="text-muted-foreground block text-xs">{result.province}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {searching ? (
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
          className="text-muted-foreground block border-t px-3 py-1.5 text-[11px] hover:underline"
        >
          Data: © OpenStreetMap contributors
        </a>
      ) : null}
    </div>
  );
}
