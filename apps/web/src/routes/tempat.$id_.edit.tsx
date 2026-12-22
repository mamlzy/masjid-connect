import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { FACILITY_LABEL, PLACE_KIND_LABEL } from "@workspace/db/label";
import { Button } from "@workspace/ui/components/button";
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
import { ChevronLeft, LocateFixed } from "lucide-react";
import { useState, type ReactNode } from "react";

import { CorrectPlace } from "@/components/proposal/correct-place";
import { loadCorrecting, useCorrecting } from "@/components/proposal/correcting";
import { NotYourProposal } from "@/components/proposal/not-your-proposal";
import { QuotaLine } from "@/components/proposal/quota-line";
import { Choice, MultiChoice } from "@/components/proposal/schedule-fields";
import { SignInFirst } from "@/components/proposal/sign-in-first";
import { useRefreshAfterAction } from "@/lib/admin";
import { orpc } from "@/lib/orpc";
import { formatDistance, distanceMeters, type PlaceDetail } from "@/lib/place";

import mapCss from "maplibre-gl/dist/maplibre-gl.css?url";

const placeDetail = (id: string) => orpc.place.detail.queryOptions({ input: { id } });

type Facility = PlaceDetail["facilities"][number];
type PlaceKind = PlaceDetail["kind"];

/**
 * Edit Proposal for a Verified Place: name, kind, position, landmark, facilities. While the
 * Place is still Proposed, its proposer corrects it here directly.
 */
export const Route = createFileRoute("/tempat/$id_/edit")({
  loader: ({ context, params }) =>
    loadCorrecting(
      context.queryClient,
      { kind: "place", id: params.id },
      async () => (await context.queryClient.ensureQueryData(placeDetail(params.id))).status,
    ),
  head: ({ loaderData }) => ({
    meta: [
      {
        title: `${loaderData?.correcting ? "Perbaiki usulan" : "Koreksi Tempat"} · Masjid Connect`,
      },
    ],
    links: loaderData?.correcting ? [{ rel: "stylesheet", href: mapCss }] : [],
  }),
  component: EditPage,
});

function EditPage() {
  const { id } = Route.useParams();
  const { data: place } = useQuery(placeDetail(id));
  const { data: me, isPending } = useQuery(orpc.profile.me.queryOptions());
  const correcting = useCorrecting("place", id, place?.status);
  if (!place) return null;

  let content: ReactNode;
  if (isPending) content = <p className="text-muted-foreground">Memuat…</p>;
  else if (!me)
    content = (
      <SignInFirst
        message="Masuk dulu untuk mengoreksi data Tempat."
        returnTo={`/tempat/${id}/edit`}
      />
    );
  else if (correcting) content = <CorrectPlace place={place} />;
  else if (place.status !== "verified") {
    content = <NotYourProposal kind="place" id={id} />;
  } else content = <FormEdit place={place} isAdmin={me.role === "admin"} />;

  return (
    <main className="mx-auto max-w-lg px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <header className="mb-4 flex items-center gap-3">
        <Link
          to="/tempat/$id"
          params={{ id }}
          aria-label="Kembali"
          className="bg-card shadow-soft grid size-9 shrink-0 place-items-center rounded-full"
        >
          <ChevronLeft className="size-5" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold tracking-tight">
            {correcting ? "Perbaiki usulan" : "Koreksi Tempat"}
          </h1>
          <p className="text-muted-foreground truncate text-[13px]">{place.name}</p>
        </div>
      </header>
      {content}
    </main>
  );
}

function FormEdit({
  place,
  isAdmin,
}: {
  place: PlaceDetail;
  /** An Admin's correction is applied right away and has no quota. */
  isAdmin: boolean;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState(place.name);
  const [kind, setKind] = useState<PlaceKind>(place.kind);
  const [address, setAddress] = useState(place.address ?? "");
  const [facilities, setFacilities] = useState<Facility[]>(place.facilities);
  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [searchLocation, setSearchLocation] = useState<"idle" | "searching" | "failed">("idle");
  const [alreadyExists, setAlreadyExists] = useState(false);
  const refreshApplied = useRefreshAfterAction();
  const quota = useQuery(orpc.proposal.quota.queryOptions());

  const send = useMutation(
    orpc.editProposal.proposePlace.mutationOptions({
      onSuccess: async (result) => {
        await Promise.all(
          [orpc.editProposal, orpc.proposal, orpc.confirmation].map((r) =>
            queryClient.invalidateQueries({ queryKey: r.key() }),
          ),
        );
        if (result.result === "already_exists") return setAlreadyExists(true);
        if (isAdmin) await refreshApplied();
        await navigate({ to: "/tempat/$id", params: { id: place.id } });
      },
    }),
  );

  const useMyLocation = () => {
    if (!("geolocation" in navigator)) return setSearchLocation("failed");
    setSearchLocation("searching");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocation({ lat: p.coords.latitude, lng: p.coords.longitude });
        setSearchLocation("idle");
      },
      () => setSearchLocation("failed"),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  };

  return (
    <form
      noValidate
      className="grid gap-6 pb-8"
      onSubmit={(e) => {
        e.preventDefault();
        send.mutate({
          placeId: place.id,
          name: name.trim(),
          kind,
          address: address.trim(),
          facilities,
          ...(location && { location }),
        });
      }}
    >
      <p className="text-muted-foreground text-sm">
        Ubah yang salah atau belum ada.{" "}
        {isAdmin
          ? "Koreksimu langsung berlaku."
          : "Data lama tetap tampil sampai koreksimu dikonfirmasi jamaah."}
      </p>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="name">Nama</FieldLabel>
          <Input id="name" value={name} onValueChange={setName} />
        </Field>
        <FieldSet>
          <FieldLegend>Jenis</FieldLegend>
          <Choice
            label="Jenis Tempat"
            selected={kind}
            options={PLACE_KIND_LABEL}
            onChange={setKind}
          />
        </FieldSet>
        <Field>
          <FieldLabel htmlFor="address">Alamat atau patokan</FieldLabel>
          <Input
            id="address"
            placeholder="Misal: samping pasar, lantai 2"
            value={address}
            onValueChange={setAddress}
          />
        </Field>
        <FieldSet>
          <FieldLegend>Fasilitas</FieldLegend>
          <MultiChoice
            label="Fasilitas"
            selected={facilities}
            options={FACILITY_LABEL}
            onChange={setFacilities}
          />
        </FieldSet>
        <FieldSet>
          <FieldLegend>Posisi</FieldLegend>
          <FieldDescription>
            Pin salah tempat? Berdiri di depan Tempat ini lalu pakai lokasimu sekarang.
          </FieldDescription>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="soft"
              disabled={searchLocation === "searching"}
              onClick={useMyLocation}
            >
              <LocateFixed />
              {searchLocation === "searching" ? "Mencari lokasi…" : "Pakai lokasi saya"}
            </Button>
            {location ? (
              <>
                <span className="text-sm">
                  Pin dipindah {formatDistance(distanceMeters(place.location, location))}
                </span>
                <Button type="button" variant="ghost" size="sm" onClick={() => setLocation(null)}>
                  Batal
                </Button>
              </>
            ) : null}
          </div>
          {searchLocation === "failed" ? <FieldError>Lokasi tidak bisa dibaca.</FieldError> : null}
        </FieldSet>
      </FieldGroup>

      <div className="grid gap-2">
        {alreadyExists ? (
          <output className="text-primary-ink block text-sm font-semibold">
            Koreksi yang sama sudah ada. Beri Konfirmasi di halaman Tempat.
          </output>
        ) : null}
        {send.error ? (
          <p role="alert" className="text-destructive text-sm font-semibold">
            {send.error.message}
          </p>
        ) : null}
        <Button type="submit" size="lg" disabled={send.isPending || quota.data?.remaining === 0}>
          {send.isPending ? "Mengirim…" : isAdmin ? "Simpan koreksi" : "Kirim koreksi"}
        </Button>
        <QuotaLine quota={quota.data} />
      </div>
    </form>
  );
}
