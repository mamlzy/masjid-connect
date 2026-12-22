import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createFileRoute,
  Link,
  notFound,
  useCanGoBack,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
import { FACILITY_LABEL, PLACE_KIND_LABEL, PRAYER_LABEL } from "@workspace/db/label";
import { dayName } from "@workspace/schedule";
import { Badge } from "@workspace/ui/components/badge";
import { buttonVariants } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import {
  BadgeCheck,
  Bike,
  Car,
  ChevronLeft,
  Droplets,
  MapPin,
  Navigation,
  PencilLine,
  Plus,
  Snowflake,
  UsersRound,
} from "lucide-react";
import { useState } from "react";

import {
  ConfirmationButtons,
  useConfirmationSummary,
} from "@/components/confirmation/confirm-buttons";
import { EditProposalNote, useEditProposal } from "@/components/edit-proposal/edit-proposal-notes";
import { OccurrenceException } from "@/components/exception/occurrence-exceptions";
import { FollowButton } from "@/components/follow-button";
import { OccurrenceCard } from "@/components/place/occurrence-card";
import { PhotoSection, placeGallery, PlaceHero } from "@/components/place/place-photos";
import { OccurrenceActions } from "@/components/share/occurrence-actions";
import { ShareButton } from "@/components/share/share-button";
import { SpeakerAvatar } from "@/components/speaker-avatar";
import { DayTabs, EmptyWeek, WeekError, WeekNavigation } from "@/components/week-navigation";
import { orpc } from "@/lib/orpc";
import {
  formatDistance,
  distanceMeters,
  directionsLink,
  speakerName,
  type PlaceDetail,
} from "@/lib/place";
import { metaOg, pageUrl } from "@/lib/share";
import { useVisitorLocation, useVisitorZone } from "@/lib/use-location";
import { selectedDay, useFocusDay, useOpenWeek } from "@/lib/week";

const placeDetail = (id: string, date?: string) =>
  orpc.place.detail.queryOptions({ input: date ? { id, date } : { id } });
const placeOg = (id: string) => orpc.share.place.queryOptions({ input: { id } });

export const Route = createFileRoute("/tempat/$id")({
  loader: async ({ context, params }) => {
    try {
      const [place, share] = await Promise.all([
        context.queryClient.ensureQueryData(placeDetail(params.id)),
        // Without Open Graph meta the page still works.
        context.queryClient.ensureQueryData(placeOg(params.id)).catch(() => null),
        context.queryClient.prefetchQuery(
          orpc.editProposal.list.queryOptions({ input: { placeId: params.id } }),
        ),
        // The hero uses the first photo; without photos, the illustration shows.
        context.queryClient.ensureQueryData(placeGallery(params.id)).catch(() => null),
      ]);
      return { name: place.name, og: share?.og ?? null };
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "NOT_FOUND" || code === "BAD_REQUEST") throw notFound();
      throw e;
    }
  },
  head: ({ loaderData, params }) => ({
    meta: loaderData?.og
      ? metaOg("place", params.id, loaderData.og)
      : [{ title: loaderData ? `${loaderData.name} · Masjid Connect` : "Masjid Connect" }],
  }),
  component: PlacePage,
  notFoundComponent: () => (
    <main className="mx-auto max-w-lg px-4 pt-16">
      <BackButton className="mb-4" />
      <h1 className="text-2xl font-extrabold">Tempat tidak ditemukan</h1>
    </main>
  ),
});

const FACILITY_ICONS = {
  motorcycle_parking: Bike,
  car_parking: Car,
  womens_area: UsersRound,
  air_conditioning: Snowflake,
  ablution_area: Droplets,
} as const;

function PlacePage() {
  const { id } = Route.useParams();
  const { data: place } = useQuery(placeDetail(id));
  if (!place) return null;
  return <PlaceContent key={id} current={place} />;
}

/** `current`: the Place with the current week, shown until another week is opened. */
function PlaceContent({ current }: { current: PlaceDetail }) {
  const { date, target, pageRef, pageStyle, openWeek } = useOpenWeek();
  const shown = useQuery({
    ...placeDetail(current.id, date),
    placeholderData: keepPreviousData,
  });
  const place = shown.data ?? current;
  useFocusDay(target, place.week);
  const visitorZone = useVisitorZone();
  const visitorLocation = useVisitorLocation();
  const proposal = place.status !== "verified";
  const route = directionsLink(place.location);

  const occurrenceDates = new Set(
    place.lectures.flatMap((lecture) => lecture.occurrences.map((occurrence) => occurrence.date)),
  );
  // Dates outside the shown week are ignored.
  const [chosen, setChosen] = useState<(string | undefined)[]>([]);
  const day = selectedDay(place.week, { today: place.today, occurrenceDates, chosen });
  const changeWeek = (next: string | undefined, nextDay?: string) => {
    openWeek(next, nextDay);
    // The day that is open now stays open until the new week is loaded.
    setChosen([nextDay, day.date]);
  };

  const dayOccurrences = place.lectures
    .flatMap((lecture) =>
      lecture.occurrences
        .filter((occurrence) => occurrence.date === day.date)
        .map((occurrence) => ({ lecture, occurrence })),
    )
    .toSorted((a, b) => a.occurrence.start.localeCompare(b.occurrence.start));
  const confirmation = useConfirmationSummary(
    "lecture",
    place.lectures.filter((lecture) => lecture.status === "proposed").map((lecture) => lecture.id),
  );
  const editProposal = useEditProposal({ placeId: place.id });
  const lectureEditProposal = (id: string) =>
    editProposal.filter((edit) => edit.target.kind === "lecture" && edit.target.id === id);

  const description = [
    place.address,
    visitorLocation ? formatDistance(distanceMeters(visitorLocation, place.location)) : null,
    `${place.followerCount.toLocaleString("id-ID")} mengikuti`,
  ].filter(Boolean);

  return (
    <main ref={pageRef} style={pageStyle} className="mx-auto max-w-lg">
      <div className="relative h-52 overflow-hidden">
        <PlaceHero place={place} />
        <BackButton className="absolute top-[max(0.75rem,env(safe-area-inset-top))] left-3.5" />
      </div>

      <div className="bg-background relative -mt-4 rounded-t-3xl px-4 pt-4 pb-6">
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <Badge>{PLACE_KIND_LABEL[place.kind]}</Badge>
          {proposal ? (
            <Badge variant="proposed">Belum terverifikasi</Badge>
          ) : (
            <Badge variant="verified">
              <BadgeCheck />
              Terverifikasi
            </Badge>
          )}
        </div>
        <h1
          className={cn(
            "text-[22px] leading-tight font-extrabold tracking-tight",
            proposal && "text-muted-foreground",
          )}
        >
          {place.name}
        </h1>
        {description.length ? (
          <p className="text-muted-foreground mt-1 flex gap-1 text-[13px]">
            <MapPin className="mt-0.5 size-3.5 shrink-0" />
            {description.join(" · ")}
          </p>
        ) : null}
        {proposal ? <PlaceConfirmation id={place.id} revision={place.revision} /> : null}
        <EditProposalNote
          list={editProposal.filter((edit) => edit.target.kind === "place")}
          className="mt-3"
        />

        <div className="mt-3.5 grid grid-cols-2 gap-2">
          <FollowButton kind="place" id={place.id} />
          <ShareButton
            variant="soft"
            shareContent={() => ({
              title: place.name,
              text: [`*${place.name}*`, place.address, "Jadwal kajian dan sholat:"]
                .filter(Boolean)
                .join("\n"),
              url: pageUrl(`/tempat/${place.id}`),
            })}
          />
          <a
            href={route.googleMaps}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: "soft" })}
          >
            <Navigation />
            Rute
          </a>
          <a
            href={route.waze}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: "secondary" })}
          >
            <Navigation />
            Waze
          </a>
        </div>

        <PrayerSchedule place={place} />

        <div className="mt-5 mb-2.5">
          <WeekNavigation
            week={place.week}
            today={place.today}
            label={`Jam ${place.timeZone}`}
            onOpen={changeWeek}
          >
            <h2 className="text-[15px] font-extrabold tracking-tight">Jadwal kajian</h2>
          </WeekNavigation>
          {shown.isError ? <WeekError onRetry={() => void shown.refetch()} /> : null}
          <DayTabs
            week={place.week}
            today={place.today}
            selected={day.date}
            occurrenceDates={occurrenceDates}
            onSelect={(selected) => setChosen([selected])}
            className="mt-2"
          />
        </div>
        <div
          role="tabpanel"
          aria-busy={shown.isPlaceholderData}
          className={cn(
            "grid gap-2 transition-opacity",
            shown.isPlaceholderData && "opacity-60 delay-150",
          )}
        >
          {dayOccurrences.length ? (
            dayOccurrences.map(({ lecture, occurrence }) => {
              const summary =
                lecture.status === "proposed" ? confirmation.get(lecture.id) : undefined;
              return (
                <OccurrenceCard
                  key={`${lecture.id}-${occurrence.date}`}
                  lecture={lecture}
                  occurrence={occurrence}
                  placeZone={place.timeZone}
                  visitorZone={visitorZone}
                >
                  <OccurrenceActions
                    lecture={lecture}
                    occurrence={occurrence}
                    place={place}
                    today={place.today}
                  />
                  {summary ? (
                    <ConfirmationButtons
                      target={{ kind: "lecture", revision: lecture.revision }}
                      summary={summary}
                      className="mt-1"
                    />
                  ) : null}
                  <OccurrenceException
                    lectureId={lecture.id}
                    occurrence={occurrence}
                    today={place.today}
                  />
                  <EditProposalNote list={lectureEditProposal(lecture.id)} className="mt-1" />
                </OccurrenceCard>
              );
            })
          ) : occurrenceDates.size === 0 ? (
            <EmptyWeek
              week={place.week}
              today={place.today}
              nextOccurrenceDate={place.nextOccurrenceDate}
              onOpen={changeWeek}
            />
          ) : (
            <p className="text-muted-foreground bg-card rounded-xl border px-3 py-4 text-center text-sm">
              Belum ada kajian di hari {dayName(day.day)}.
            </p>
          )}
        </div>
        <Link
          to="/tempat/$id/usulkan"
          params={{ id: place.id }}
          className={buttonVariants({ variant: "soft", className: "mt-2.5 w-full" })}
        >
          <Plus />
          Usulkan kajian
        </Link>

        {place.speakers.length ? (
          <section className="mt-5">
            <h2 className="mb-2.5 text-[15px] font-extrabold tracking-tight">Pemateri di sini</h2>
            <ul className="-mx-4 flex [scrollbar-width:none] gap-3.5 overflow-x-auto px-4">
              {place.speakers.map((speaker) => (
                <li
                  key={speaker.id}
                  className="grid w-[72px] shrink-0 justify-items-center gap-1.5 text-center text-[11px] leading-tight font-semibold"
                >
                  <Link
                    to="/pemateri/$id"
                    params={{ id: speaker.id }}
                    className="grid justify-items-center gap-1.5"
                  >
                    <SpeakerAvatar gender={speaker.gender} className="size-14" />
                    {speakerName(speaker)}
                  </Link>
                  <FollowButton kind="speaker" id={speaker.id} size="sm" />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <PhotoSection place={place} />

        {place.facilities.length ? (
          <section className="mt-5">
            <h2 className="mb-2.5 text-[15px] font-extrabold tracking-tight">Fasilitas</h2>
            <ul className="flex flex-wrap gap-1.5">
              {place.facilities.map((f) => {
                const Icon = FACILITY_ICONS[f];
                return (
                  <li key={f}>
                    <Badge variant="outline" className="py-1">
                      <Icon />
                      {FACILITY_LABEL[f]}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {proposal ? null : (
          <Link
            to="/tempat/$id/edit"
            params={{ id: place.id }}
            className={buttonVariants({ variant: "ghost", className: "mt-4 w-full" })}
          >
            <PencilLine />
            {place.facilities.length ? "Koreksi data Tempat" : "Koreksi data atau isi fasilitas"}
          </Link>
        )}
      </div>
    </main>
  );
}

/** Proposed Place: people who know it can confirm or reject it, its proposer can withdraw it. */
function PlaceConfirmation({ id, revision }: { id: string; revision: number }) {
  const summary = useConfirmationSummary("place", [id]).get(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  if (!summary) return null;
  return (
    <ConfirmationButtons
      target={{ kind: "place", revision }}
      summary={summary}
      className="mt-3 border-t-0 pt-0"
      // A Withdrawn Place has no page anymore; without its cache, Back cannot show it either.
      onWithdrawn={async () => {
        await navigate({ to: "/peta", replace: true });
        queryClient.removeQueries({ queryKey: orpc.place.detail.key({ input: { id } }) });
        queryClient.removeQueries({ queryKey: orpc.share.place.key({ input: { id } }) });
      }}
    />
  );
}

function PrayerSchedule({ place }: { place: PlaceDetail }) {
  const { today, next } = place.prayer;
  return (
    <section aria-label={`Jadwal sholat hari ini (${place.timeZone})`} className="mt-3.5">
      <ol className="bg-card shadow-soft grid grid-cols-5 gap-1 rounded-xl border p-1.5">
        {today.map((prayerTime) => {
          const isNext = prayerTime.prayer === next.prayer;
          return (
            <li
              key={prayerTime.prayer}
              aria-current={isNext ? "time" : undefined}
              className={cn(
                "text-muted-foreground grid rounded-xl py-1.5 text-center text-[11px] font-semibold",
                isNext && "bg-primary text-primary-foreground",
              )}
            >
              {PRAYER_LABEL[prayerTime.prayer]}
              <b className={cn("text-foreground text-[13px]", isNext && "text-primary-foreground")}>
                {prayerTime.time}
              </b>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function BackButton({ className }: { className?: string }) {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const classes = cn(
    "bg-card text-foreground shadow-soft grid size-9 place-items-center rounded-full",
    className,
  );
  return canGoBack ? (
    <button
      type="button"
      aria-label="Kembali"
      className={classes}
      onClick={() => router.history.back()}
    >
      <ChevronLeft className="size-5" />
    </button>
  ) : (
    <Link to="/peta" aria-label="Kembali ke Peta" className={classes}>
      <ChevronLeft className="size-5" />
    </Link>
  );
}
