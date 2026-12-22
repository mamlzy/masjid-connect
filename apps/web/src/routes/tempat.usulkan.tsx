import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { PLACE_KIND_LABEL } from "@workspace/db/label";
import { Button, buttonVariants } from "@workspace/ui/components/button";
import { Card, CardContent } from "@workspace/ui/components/card";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@workspace/ui/components/field";
import { Input } from "@workspace/ui/components/input";
import { Textarea } from "@workspace/ui/components/textarea";
import { ToggleGroup, ToggleGroupItem } from "@workspace/ui/components/toggle-group";
import { CalendarPlus, ChevronLeft, ChevronRight, Crosshair, MapPin, X } from "lucide-react";
import { useRef, useState } from "react";

import { MapSearchBox } from "@/components/map/map-search-box";
import { PlaceMap, type View } from "@/components/map/place-map";
import { SignInFirst } from "@/components/proposal/sign-in-first";
import { SimilarPlacesPanel } from "@/components/proposal/similar-places";
import { selectAction, type MapSearchResult, type PlaceSuggestion } from "@/lib/map-search";
import { INITIAL_CENTER } from "@/lib/map/config";
import type { MapFocus, Point } from "@/lib/map/focus";
import { useTheme } from "@/lib/map/use-map-theme";
import { orpc, type Outputs } from "@/lib/orpc";
import {
  SAMPLE_NAMES,
  INITIAL_PLACE_FIELDS,
  fillFromSuggestion,
  validatePlace,
  type PlaceFields,
  type PlaceKind,
  type PlaceErrors,
  type SimilarPlaces,
} from "@/lib/place-proposal";
import { useDebounce } from "@/lib/use-debounce";

import mapCss from "maplibre-gl/dist/maplibre-gl.css?url";

/** A new pin counts as precise enough from this zoom (roughly one building block). */
const ZOOM_MINIMAL = 16;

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
  const returnTo = `/tempat/usulkan${search.lat !== undefined && search.lng !== undefined ? `?lat=${search.lat}&lng=${search.lng}&zoom=${search.zoom ?? ZOOM_MINIMAL}` : ""}`;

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
        <PlaceProposalForm start={search} isAdmin={me.role === "admin"} />
      ) : (
        <SignInFirst message="Masuk dulu untuk mengusulkan Tempat." returnTo={returnTo} />
      )}
    </main>
  );
}

type PlacePin = Outputs["map"]["places"]["places"][number];
const NO_PLACE: PlacePin[] = [];
/** Place for the "sudah ada di peta" card: from a `nearby` pin or from a search result. */
type SelectedPlace = Pick<PlacePin, "id" | "name">;

function PlaceProposalForm({
  start,
  isAdmin,
}: {
  start: SearchToPropose;
  /** An Admin's entry is Verified right away and has no quota. */
  isAdmin: boolean;
}) {
  const queryClient = useQueryClient();
  const theme = useTheme();
  const [initialView] = useState(() =>
    start.lat !== undefined && start.lng !== undefined
      ? { lat: start.lat, lng: start.lng, zoom: Math.max(start.zoom ?? ZOOM_MINIMAL, ZOOM_MINIMAL) }
      : undefined,
  );
  const [view, setView] = useState<View | null>(null);
  const [pin, setPin] = useState<Point | null>(null);
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const [selected, setSelected] = useState<SelectedPlace | null>(null);
  const [locationFailed, setLocationFailed] = useState(false);

  const [fields, setFields] = useState<PlaceFields>(INITIAL_PLACE_FIELDS);
  // The last suggestion that filled name/kind, to recognize fields the User hasn't changed.
  const lastSuggestion = useRef<PlaceSuggestion | null>(null);
  const [errors, setErrors] = useState<PlaceErrors>({});
  const [alreadyTried, setAlreadyTried] = useState(false);
  const [created, setCreated] = useState<{ id: string; name: string } | null>(null);
  const quota = useQuery(orpc.proposal.quota.queryOptions());

  const zoomEnough = (view?.zoom ?? 0) >= ZOOM_MINIMAL;

  // Places already around the pin, so the User sees the neighbours.
  const { data: nearby } = useQuery(
    orpc.map.places.queryOptions({
      input: view ?? { bounds: { west: 0, south: 0, east: 1, north: 1 }, zoom: 0 },
      enabled: view !== null && zoomEnough,
      placeholderData: keepPreviousData,
    }),
  );

  // Check for duplicates while typing and moving the pin.
  const check = useDebounce(
    pin && fields.name.trim().length >= 3 ? { name: fields.name.trim(), location: pin } : null,
    400,
  );
  const { data: similarLive } = useQuery({
    ...orpc.place.checkDuplicates.queryOptions({
      input: check ?? { name: "", location: { lat: 0, lng: 0 } },
    }),
    enabled: check !== null && zoomEnough,
  });

  const send = useMutation(
    orpc.place.propose.mutationOptions({
      onSuccess: async (result, input) => {
        if (result.result === "duplicate") return;
        await Promise.all(
          [orpc.map, orpc.proposal, orpc.admin].map((r) =>
            queryClient.invalidateQueries({ queryKey: r.key() }),
          ),
        );
        setCreated({ id: result.place.id, name: input.name });
        window.scrollTo({ top: 0, behavior: "smooth" });
      },
    }),
  );
  const similarOnSubmit: SimilarPlaces[] | null =
    send.data?.result === "duplicate" ? send.data.duplicates : null;
  const similar = similarOnSubmit ?? (similarLive?.length ? similarLive : null);

  const update = (partial: Partial<PlaceFields>) => {
    const next = { ...fields, ...partial };
    setFields(next);
    if (alreadyTried) setErrors(validatePlace(next));
    if (send.data || send.error) send.reset();
  };

  const submit = (notDuplicate: boolean) => {
    const wrong = validatePlace(fields);
    setAlreadyTried(true);
    setErrors(wrong);
    if (Object.keys(wrong).length || !pin || !zoomEnough || !fields.kind) return;
    send.mutate({
      kind: fields.kind,
      name: fields.name.trim(),
      landmark: fields.landmark.trim() || undefined,
      location: pin,
      notDuplicate,
    });
  };

  // The pin is always at the map center, so it moves to the picked result. A large area
  // result (city, village) leaves zoom < ZOOM_MINIMAL, and the "Perbesar peta" chip stays.
  // An OSM mosque/musalla that is not a Place yet fills name + kind when the name is still
  // empty or still from the previous suggestion; the duplicate check then runs as when
  // the name is typed.
  const selectResult = (result: MapSearchResult) => {
    const action = selectAction(result);
    setFocus(action.focus);
    setSelected(action.place);
    const filled = fillFromSuggestion(fields, action.suggestion, lastSuggestion.current);
    if (filled === fields) return;
    lastSuggestion.current = action.suggestion;
    update(filled);
  };

  const myLocation = () => {
    setLocationFailed(false);
    navigator.geolocation.getCurrentPosition(
      (pos) => setFocus({ lat: pos.coords.latitude, lng: pos.coords.longitude, zoom: 17 }),
      () => setLocationFailed(true),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  if (created) return <ProposedPlace place={created} isAdmin={isAdmin} />;

  const remaining = quota.data?.remaining;

  return (
    <form
      noValidate
      className="grid gap-6 pb-8"
      onSubmit={(e) => {
        e.preventDefault();
        submit(false);
      }}
    >
      <FieldSet>
        <FieldLegend>Titik Tempat</FieldLegend>
        <div className="relative -mx-4 h-[44svh] min-h-72 overflow-hidden sm:mx-0 sm:rounded-xl">
          <PlaceMap
            theme={theme}
            places={zoomEnough ? (nearby?.places ?? NO_PLACE) : NO_PLACE}
            clusters={[]}
            selected={selected?.id ?? null}
            bottomSpace={0}
            start={initialView}
            focus={focus}
            onViewChange={setView}
            onCenterChange={(point) => {
              setPin(point);
              if (send.data || send.error) send.reset();
            }}
            onSelect={(id) =>
              setSelected(id ? (nearby?.places.find((place) => place.id === id) ?? null) : null)
            }
          />
          {/* Pin in the middle: the map moves, the pin's tip points at the center. */}
          <div
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-1/2 z-10 -translate-x-1/2 -translate-y-full"
          >
            <MapPin
              className="text-primary fill-primary-soft size-10 drop-shadow-md"
              strokeWidth={2.2}
            />
          </div>
          {/* Search box floating on top; the zoom hint chip below it. */}
          <div className="pointer-events-none absolute inset-x-3 top-3 z-20 grid gap-2">
            <MapSearchBox
              center={pin ?? initialView ?? INITIAL_CENTER}
              onSelect={selectResult}
              className="pointer-events-auto"
            />
            <p className="bg-card/95 shadow-soft mx-auto w-fit rounded-full px-3 py-1.5 text-center text-xs font-semibold">
              {zoomEnough
                ? "Geser peta sampai pin tepat di Tempat"
                : "Perbesar peta agar pin tepat"}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="shadow-soft absolute right-3 bottom-8 z-10"
            onClick={myLocation}
          >
            <Crosshair />
            Lokasi saya
          </Button>
        </div>
        {locationFailed ? (
          <FieldDescription className="text-destructive">
            Lokasi tidak bisa dibaca. Geser peta secara manual.
          </FieldDescription>
        ) : null}
        {selected ? (
          <div className="bg-card flex items-center gap-2 rounded-xl border p-3 text-sm">
            <p className="min-w-0 flex-1">
              <span className="font-bold">{selected.name}</span> sudah ada di peta.
            </p>
            <Link
              to="/tempat/$id"
              params={{ id: selected.id }}
              className={buttonVariants({ size: "sm", variant: "soft" })}
            >
              Buka
              <ChevronRight />
            </Link>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label="Tutup"
              onClick={() => setSelected(null)}
            >
              <X />
            </Button>
          </div>
        ) : null}
        {alreadyTried && !zoomEnough ? (
          <FieldError>Perbesar peta dan taruh pin tepat di Tempat</FieldError>
        ) : null}
      </FieldSet>

      <FieldGroup>
        <FieldSet>
          <FieldLegend>Jenis</FieldLegend>
          <ToggleGroup<PlaceKind>
            aria-label="Jenis Tempat"
            deselectable={false}
            value={fields.kind ? [fields.kind] : []}
            onValueChange={([kind]) => kind && update({ kind })}
          >
            {(Object.keys(PLACE_KIND_LABEL) as PlaceKind[]).map((kind) => (
              <ToggleGroupItem key={kind} value={kind}>
                {PLACE_KIND_LABEL[kind]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <FieldError>{errors.kind}</FieldError>
        </FieldSet>

        <Field>
          <FieldLabel htmlFor="name">Nama</FieldLabel>
          <Input
            id="name"
            placeholder={fields.kind ? SAMPLE_NAMES[fields.kind] : "Misal: Aula Serbaguna RW 05"}
            value={fields.name}
            aria-invalid={errors.name ? true : undefined}
            onValueChange={(name) => update({ name })}
          />
          <FieldError>{errors.name}</FieldError>
        </Field>

        <Field>
          <FieldLabel htmlFor="landmark">Alamat atau patokan (opsional)</FieldLabel>
          <Textarea
            id="landmark"
            placeholder="Misal: belakang pos ronda, sebelah lapangan voli"
            value={fields.landmark}
            aria-invalid={errors.landmark ? true : undefined}
            onChange={(e) => update({ landmark: e.target.value })}
          />
          <FieldDescription>Bantu jamaah menemukan pintu masuknya.</FieldDescription>
          <FieldError>{errors.landmark}</FieldError>
        </Field>
      </FieldGroup>

      {similar ? (
        <SimilarPlacesPanel
          list={similar}
          sending={send.isPending}
          onNotDuplicate={() => submit(true)}
        />
      ) : (
        <div className="grid gap-2">
          {send.error ? (
            <p role="alert" className="text-destructive text-sm font-semibold">
              {send.error.message}
            </p>
          ) : null}
          <Button type="submit" size="lg" disabled={send.isPending || remaining === 0}>
            {send.isPending ? "Mengirim…" : isAdmin ? "Simpan Tempat" : "Kirim usulan"}
          </Button>
          {quota.data && quota.data.limit !== null ? (
            <p className="text-muted-foreground text-center text-xs">
              {remaining === 0
                ? `Batas ${quota.data.limit} Usulan per hari tercapai. Coba lagi besok.`
                : `Sisa ${remaining} dari ${quota.data.limit} Usulan hari ini${quota.data.newAccount ? " (akun baru)" : ""}.`}
            </p>
          ) : null}
        </div>
      )}
    </form>
  );
}

/** After submitting: go straight on to proposing a Lecture at this new Place. */
function ProposedPlace({
  place,
  isAdmin,
}: {
  place: { id: string; name: string };
  isAdmin: boolean;
}) {
  return (
    <Card>
      <CardContent className="grid gap-3">
        <div>
          <p className="text-lg font-extrabold tracking-tight">
            {isAdmin ? "Tempat disimpan" : "Tempat diusulkan"}
          </p>
          <p className="text-muted-foreground text-sm">
            {isAdmin
              ? `${place.name} sudah tampil di peta dan langsung Terverifikasi.`
              : `${place.name} sudah tampil di peta sebagai Usulan. Jamaah lain bisa mengonfirmasinya.`}
          </p>
        </div>
        <Link
          to="/tempat/$id/usulkan"
          params={{ id: place.id }}
          className={buttonVariants({ size: "lg" })}
        >
          <CalendarPlus />
          Usulkan kajian di sini
        </Link>
        <Link
          to="/tempat/$id"
          params={{ id: place.id }}
          className={buttonVariants({ variant: "soft" })}
        >
          Lihat Tempat
        </Link>
      </CardContent>
    </Card>
  );
}
