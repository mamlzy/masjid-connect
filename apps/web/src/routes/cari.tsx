import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CITIES } from "@workspace/db/cities";
import { PLACE_KIND_LABEL } from "@workspace/db/label";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { BookOpen, LoaderCircle, MapPin, Search, SearchX, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { SpeakerAvatar } from "@/components/speaker-avatar";
import { orpc } from "@/lib/orpc";
import { formatDistance, speakerName } from "@/lib/place";
import type { SearchResult } from "@/lib/speaker";
import { useDebounce } from "@/lib/use-debounce";
import { useVisitorLocation } from "@/lib/use-location";

/** Typing pause before searching, so the API isn't called on every letter. */
const DELAY_MS = 300;
/** Queries this short aren't searched yet: 1-letter trigram results are useless. */
const MIN_LETTERS = 2;

export const Route = createFileRoute("/cari")({
  validateSearch: (search: Record<string, unknown>): { q?: string } =>
    typeof search.q === "string" && search.q ? { q: search.q } : {},
  head: () => ({ meta: [{ title: "Cari · Masjid Connect" }] }),
  component: SearchPage,
});

/** Location for sorting results: GPS when already allowed, otherwise the chosen city. */
function useSearchLocation() {
  const gps = useVisitorLocation();
  const { data: me } = useQuery(orpc.profile.me.queryOptions());
  if (gps) return gps;
  const city = CITIES.find((option) => option.id === me?.city);
  return city ? { lng: city.center.x, lat: city.center.y } : undefined;
}

function SearchPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [text, setText] = useState(search.q ?? "");
  const query = useDebounce(text.trim(), DELAY_MS);
  const location = useSearchLocation();

  // Keep the query in the URL so coming back from a result shows the same search.
  useEffect(() => {
    void navigate({ search: query ? { q: query } : {}, replace: true });
  }, [query, navigate]);

  const enough = query.length >= MIN_LETTERS;
  const result = useQuery({
    ...orpc.search.combined.queryOptions({ input: { q: query, location } }),
    enabled: enough,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
  const loading = text.trim() !== query || (enough && result.isFetching);

  return (
    <main className="mx-auto max-w-lg px-4 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <h1 className="text-2xl font-extrabold tracking-tight">Cari</h1>

      <search>
        <form
          className="bg-card shadow-soft focus-within:ring-primary/40 mt-3 flex items-center gap-2 rounded-2xl border px-3.5 focus-within:ring-2"
          onSubmit={(e) => {
            e.preventDefault();
            (document.activeElement as HTMLElement | null)?.blur();
          }}
        >
          {loading ? (
            <LoaderCircle
              aria-hidden
              className="text-muted-foreground size-5 shrink-0 animate-spin"
            />
          ) : (
            <Search aria-hidden className="text-muted-foreground size-5 shrink-0" />
          )}
          <input
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            aria-label="Cari Pemateri, Tempat, atau kajian"
            placeholder="Cari kajian, pemateri, masjid…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent py-3 text-[15px] font-medium outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {text ? (
            <button
              type="button"
              aria-label="Hapus pencarian"
              onClick={() => setText("")}
              className="text-muted-foreground -mr-1 grid size-8 shrink-0 place-items-center rounded-full"
            >
              <X className="size-4" />
            </button>
          ) : null}
        </form>
      </search>

      <div aria-live="polite" aria-busy={loading} className="mt-5">
        {!enough ? (
          <Hint icon={<Search />}>
            {text.trim() ? "Ketik minimal 2 huruf." : "Cari Pemateri, Tempat, atau tema kajian."}
            <span className="text-muted-foreground block text-xs">
              Misal "UAH" atau "Istiqlal".
            </span>
          </Hint>
        ) : result.isError && !result.data ? (
          <Hint icon={<SearchX />}>
            Pencarian gagal dimuat.
            <Button variant="soft" size="sm" className="mt-2" onClick={() => void result.refetch()}>
              Coba lagi
            </Button>
          </Hint>
        ) : !result.data ? (
          <LoadingSkeleton />
        ) : (
          <ResultList result={result.data} query={query} dimmed={loading} />
        )}
      </div>
    </main>
  );
}

function ResultList({
  result,
  query,
  dimmed,
}: {
  result: SearchResult;
  query: string;
  dimmed: boolean;
}) {
  if (!result.speakers.length && !result.places.length && !result.lectures.length) {
    return (
      <Hint icon={<SearchX />}>
        Tidak ada hasil untuk "{query}".
        <span className="text-muted-foreground block text-xs">
          Coba ejaan lain atau nama lengkap.
        </span>
      </Hint>
    );
  }
  return (
    <div
      className={cn(
        "grid grid-cols-[minmax(0,1fr)] gap-5 transition-opacity",
        dimmed && "opacity-60",
      )}
    >
      {result.speakers.length ? (
        <Group title="Pemateri">
          {result.speakers.map((speaker) => (
            <ResultRow
              key={speaker.id}
              to="/pemateri/$id"
              id={speaker.id}
              icon={<SpeakerAvatar gender={speaker.gender} className="size-10" />}
              title={speakerName(speaker)}
              description={[
                speaker.alias.length ? speaker.alias.join(", ") : null,
                speaker.distanceMeters == null ? null : formatDistance(speaker.distanceMeters),
              ]}
              proposal={speaker.status === "proposed"}
            />
          ))}
        </Group>
      ) : null}
      {result.places.length ? (
        <Group title="Tempat">
          {result.places.map((place) => (
            <ResultRow
              key={place.id}
              to="/tempat/$id"
              id={place.id}
              icon={
                <RoundIcon>
                  <MapPin />
                </RoundIcon>
              }
              title={place.name}
              description={[
                PLACE_KIND_LABEL[place.kind],
                place.address,
                place.distanceMeters == null ? null : formatDistance(place.distanceMeters),
              ]}
              proposal={place.status === "proposed"}
            />
          ))}
        </Group>
      ) : null}
      {result.lectures.length ? (
        <Group title="Kajian">
          {result.lectures.map((lecture) => (
            <ResultRow
              key={lecture.id}
              to="/tempat/$id"
              id={lecture.place.id}
              icon={
                <RoundIcon>
                  <BookOpen />
                </RoundIcon>
              }
              title={lecture.title}
              description={[
                lecture.topic,
                lecture.speakers.map(speakerName).join(", ") || null,
                lecture.place.name,
                lecture.distanceMeters == null ? null : formatDistance(lecture.distanceMeters),
              ]}
              proposal={lecture.status === "proposed"}
            />
          ))}
        </Group>
      ) : null}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-muted-foreground mb-2 text-xs font-extrabold tracking-wide uppercase">
        {title}
      </h2>
      <ul className="bg-card shadow-soft divide-y overflow-hidden rounded-xl border">{children}</ul>
    </section>
  );
}

function ResultRow({
  to,
  id,
  icon,
  title,
  description,
  proposal,
}: {
  to: "/pemateri/$id" | "/tempat/$id";
  id: string;
  icon: ReactNode;
  title: string;
  description: (string | null)[];
  proposal: boolean;
}) {
  const details = description.filter(Boolean).join(" · ");
  return (
    <li>
      <Link
        to={to}
        params={{ id }}
        className="active:bg-muted flex items-center gap-3 px-3 py-2.5 transition-colors"
      >
        {icon}
        <span className="min-w-0 flex-1">
          <span
            className={cn("block truncate text-sm font-bold", proposal && "text-muted-foreground")}
          >
            {title}
          </span>
          {details ? (
            <span className="text-muted-foreground block truncate text-xs">{details}</span>
          ) : null}
        </span>
        {proposal ? <Badge variant="proposed">Usulan</Badge> : null}
      </Link>
    </li>
  );
}

function RoundIcon({ children }: { children: ReactNode }) {
  return (
    <span className="bg-primary-soft text-primary-ink grid size-10 shrink-0 place-items-center rounded-full [&>svg]:size-5">
      {children}
    </span>
  );
}

function Hint({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="text-muted-foreground grid justify-items-center gap-2 pt-10 text-center text-sm font-medium">
      <span className="bg-primary-soft text-primary-ink grid size-14 place-items-center rounded-full [&>svg]:size-6">
        {icon}
      </span>
      <div className="text-foreground">{children}</div>
    </div>
  );
}

function LoadingSkeleton() {
  return (
    <div aria-label="Memuat hasil" className="grid gap-2">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="bg-card flex items-center gap-3 rounded-xl border px-3 py-2.5">
          <span className="bg-muted size-10 shrink-0 animate-pulse rounded-full" />
          <span className="grid flex-1 gap-1.5">
            <span className="bg-muted h-3.5 w-2/3 animate-pulse rounded" />
            <span className="bg-muted h-3 w-1/3 animate-pulse rounded" />
          </span>
        </div>
      ))}
    </div>
  );
}
