import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { PLACE_KIND_LABEL } from "@workspace/db/label";
import { Button, buttonVariants } from "@workspace/ui/components/button";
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
import { ChevronRight, Crosshair, MapPin, X } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

import { MapSearchBox } from "@/components/map/map-search-box";
import { PlaceMap, type View } from "@/components/map/place-map";
import { selectAction, type MapSearchResult, type PlaceSuggestion } from "@/lib/map-search";
import { INITIAL_CENTER } from "@/lib/map/config";
import type { MapFocus, Point } from "@/lib/map/focus";
import { useTheme } from "@/lib/map/use-map-theme";
import { orpc, type Inputs, type Outputs } from "@/lib/orpc";
import { distanceMeters, formatDistance, type PlaceDetail } from "@/lib/place";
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

import { SimilarPlacesPanel } from "./similar-places";

/** A new pin counts as precise enough from this zoom (roughly one building block). */
export const MINIMUM_ZOOM = 16;

type PlacePin = Outputs["map"]["places"]["places"][number];
const NO_PLACE: PlacePin[] = [];
/** Place for the "sudah ada di peta" card: from a `nearby` pin or from a search result. */
type SelectedPlace = Pick<PlacePin, "id" | "name">;

/**
 * Kind, name, landmark and a pin on a map, for a new Place (`ProposePlace`) or to correct a saved
 * one (`CorrectPlace`). The page needs the MapLibre stylesheet.
 */
export function PlaceForm({
  start = {},
  saved,
  save,
  renderSubmit,
}: {
  start?: { lat?: number; lng?: number; zoom?: number };
  /** The Place to start from; it does not count as a neighbour or duplicate of itself. */
  saved?: PlaceDetail;
  /** Sends the form; resolves to similar Places if there are any and nothing was saved. */
  save: (input: Inputs["place"]["propose"]) => Promise<SimilarPlaces[] | null>;
  renderSubmit: (sending: boolean) => ReactNode;
}) {
  const theme = useTheme();
  const savedLocation = saved?.location;
  const [initialView] = useState(() =>
    savedLocation
      ? { ...savedLocation, zoom: 17 }
      : start.lat !== undefined && start.lng !== undefined
        ? {
            lat: start.lat,
            lng: start.lng,
            zoom: Math.max(start.zoom ?? MINIMUM_ZOOM, MINIMUM_ZOOM),
          }
        : undefined,
  );
  const [view, setView] = useState<View | null>(null);
  const [pin, setPin] = useState<Point | null>(savedLocation ?? null);
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const [selected, setSelected] = useState<SelectedPlace | null>(null);
  const [locationFailed, setLocationFailed] = useState(false);

  const [fields, setFields] = useState<PlaceFields>(
    saved
      ? { kind: saved.kind, name: saved.name, landmark: saved.address ?? "" }
      : INITIAL_PLACE_FIELDS,
  );
  // The last suggestion that filled name/kind, to recognize fields the User hasn't changed.
  const lastSuggestion = useRef<PlaceSuggestion | null>(null);
  const [errors, setErrors] = useState<PlaceErrors>({});
  const [alreadyTried, setAlreadyTried] = useState(false);
  const [similarOnSubmit, setSimilarOnSubmit] = useState<SimilarPlaces[] | null>(null);

  // The pin of a saved Place is precise already, even if the map never loads.
  const zoomEnough = view ? view.zoom >= MINIMUM_ZOOM : saved !== undefined;
  // Loading or zooming the map can shift its center by a hair; that is not a new position.
  const moved = savedLocation && pin ? distanceMeters(savedLocation, pin) : 0;
  const location = savedLocation && moved < 1 ? savedLocation : pin;

  // Places already around the pin, so the User sees the neighbours.
  const { data: nearby } = useQuery(
    orpc.map.places.queryOptions({
      input: view ?? { bounds: { west: 0, south: 0, east: 1, north: 1 }, zoom: 0 },
      enabled: view !== null && zoomEnough,
      placeholderData: keepPreviousData,
    }),
  );
  const neighbours = nearby?.places.filter((place) => place.id !== saved?.id) ?? NO_PLACE;

  // Check for duplicates while typing and moving the pin; not while a saved Place
  // still has its own name and position.
  const trimmedName = fields.name.trim();
  const checkNeeded = !saved || trimmedName !== saved.name || location !== savedLocation;
  const check = useDebounce(
    location && trimmedName.length >= 3 && checkNeeded
      ? { name: trimmedName, location, exceptId: saved?.id }
      : null,
    400,
  );
  const { data: similarLive } = useQuery({
    ...orpc.place.checkDuplicates.queryOptions({
      input: check ?? { name: "", location: { lat: 0, lng: 0 } },
    }),
    enabled: check !== null && zoomEnough,
  });

  const send = useMutation({ mutationFn: save, onSuccess: setSimilarOnSubmit });
  const similar = similarOnSubmit ?? (similarLive?.length ? similarLive : null);
  /** The answer to the last submit was about the previous name, kind or position. */
  const forgetSubmit = () => {
    setSimilarOnSubmit(null);
    if (send.error) send.reset();
  };

  const update = (partial: Partial<PlaceFields>) => {
    const next = { ...fields, ...partial };
    setFields(next);
    if (alreadyTried) setErrors(validatePlace(next));
    forgetSubmit();
  };

  const submit = (notDuplicate: boolean) => {
    const wrong = validatePlace(fields);
    setAlreadyTried(true);
    setErrors(wrong);
    if (Object.keys(wrong).length || !location || !zoomEnough || !fields.kind) return;
    send.mutate({
      kind: fields.kind,
      name: trimmedName,
      landmark: fields.landmark.trim() || undefined,
      location,
      notDuplicate,
    });
  };

  // The pin is always at the map center, so it moves to the picked result. A large area
  // result (city, village) leaves zoom < MINIMUM_ZOOM, and the "Perbesar peta" chip stays.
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
            places={zoomEnough ? neighbours : NO_PLACE}
            clusters={[]}
            selected={selected?.id ?? null}
            bottomSpace={0}
            start={initialView}
            focus={focus}
            onViewChange={setView}
            onCenterChange={(point) => {
              setPin(point);
              forgetSubmit();
            }}
            onSelect={(id) => setSelected(neighbours.find((place) => place.id === id) ?? null)}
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
        {savedLocation && moved >= 1 ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>Pin dipindah {moved < 10 ? "beberapa meter" : formatDistance(moved)}</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setFocus({ ...savedLocation, zoom: 17 })}
            >
              Batal
            </Button>
          </div>
        ) : null}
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

      <div className="grid gap-2">
        {send.error ? (
          <p role="alert" className="text-destructive text-sm font-semibold">
            {send.error.message}
          </p>
        ) : null}
        {similar && location ? (
          <SimilarPlacesPanel
            input={{ name: trimmedName, location, exceptId: saved?.id }}
            list={similar}
            onListChange={setSimilarOnSubmit}
            sending={send.isPending}
            correcting={saved !== undefined}
            onNotDuplicate={() => submit(true)}
          />
        ) : (
          renderSubmit(send.isPending)
        )}
      </div>
    </form>
  );
}
