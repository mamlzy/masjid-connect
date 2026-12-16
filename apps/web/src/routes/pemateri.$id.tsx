import { useQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  Link,
  notFound,
  redirect,
  useCanGoBack,
  useRouter,
} from "@tanstack/react-router";
import { dayName } from "@workspace/schedule";
import { Badge } from "@workspace/ui/components/badge";
import { buttonVariants } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { BadgeCheck, ChevronLeft, ChevronRight, ExternalLink, MapPin } from "lucide-react";

import { OccurrenceCard } from "@/components/place/occurrence-card";
import { SpeakerAvatar } from "@/components/speaker-avatar";
import { ProposeSpeakerPhoto } from "@/components/speaker/propose-photo";
import { orpc } from "@/lib/orpc";
import { formatDistance, formatShortDate, distanceMeters } from "@/lib/place";
import { labelLink, fullName, type SpeakerProfile } from "@/lib/speaker";
import { useVisitorLocation, useVisitorZone } from "@/lib/use-location";

const speakerProfile = (id: string) => orpc.speaker.profile.queryOptions({ input: { id } });

export const Route = createFileRoute("/pemateri/$id")({
  loader: async ({ context, params }) => {
    let profile: SpeakerProfile;
    try {
      profile = await context.queryClient.ensureQueryData(speakerProfile(params.id));
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "NOT_FOUND" || code === "BAD_REQUEST") throw notFound();
      throw e;
    }
    // A Speaker an Admin merged away: the old link redirects to the target's profile.
    if (profile.id !== params.id) {
      throw redirect({
        to: "/pemateri/$id",
        params: { id: profile.id },
        replace: true,
        statusCode: 301,
      });
    }
    return profile;
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `${fullName(loaderData)} · Masjid Connect` : "Masjid Connect" }],
  }),
  component: SpeakerPage,
  notFoundComponent: () => (
    <main className="mx-auto max-w-lg px-4 pt-16">
      <BackButton className="mb-4" />
      <h1 className="text-2xl font-extrabold">Pemateri tidak ditemukan</h1>
    </main>
  ),
});

function SpeakerPage() {
  const { id } = Route.useParams();
  const { data: profile } = useQuery(speakerProfile(id));
  if (!profile) return null;
  return <SpeakerContent profile={profile} />;
}

function SpeakerContent({ profile }: { profile: SpeakerProfile }) {
  const visitorZone = useVisitorZone();
  const visitorLocation = useVisitorLocation();
  const proposal = profile.status === "proposed";

  // This week's Occurrences across all Places, grouped by date (Place local time).
  const occurrences = profile.lectures
    .flatMap((lecture) => lecture.occurrences.map((occurrence) => ({ lecture, occurrence })))
    .toSorted((a, b) => a.occurrence.start.localeCompare(b.occurrence.start));
  const perDay = profile.week
    .map((weekDay) => ({
      ...weekDay,
      occurrences: occurrences.filter((occurrence) => occurrence.occurrence.date === weekDay.date),
    }))
    .filter((weekDay) => weekDay.occurrences.length);

  return (
    <main className="mx-auto max-w-lg px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-6">
      <BackButton />

      <header className="mt-3 grid justify-items-center text-center">
        <SpeakerAvatar
          gender={profile.gender}
          photo={profile.photo}
          className="ring-card shadow-soft size-24 ring-4"
          label={profile.photo ? `Foto ${profile.name}` : `Foto ${profile.name} belum ada`}
        />
        <h1
          className={cn(
            "mt-3 text-[22px] leading-tight font-extrabold tracking-tight",
            proposal && "text-muted-foreground",
          )}
        >
          {fullName(profile)}
        </h1>
        {profile.alias.length ? (
          <p className="text-muted-foreground mt-0.5 text-[13px]">
            Dikenal juga: {profile.alias.join(", ")}
          </p>
        ) : null}
        <div className="mt-2">
          {proposal ? (
            <Badge variant="proposed">Belum terverifikasi</Badge>
          ) : (
            <Badge variant="verified">
              <BadgeCheck />
              Terverifikasi
            </Badge>
          )}
        </div>
        {profile.links.length ? (
          <ul className="mt-3.5 flex flex-wrap justify-center gap-2">
            {profile.links.map((url) => (
              <li key={url}>
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonVariants({ variant: "soft", size: "sm" })}
                >
                  <ExternalLink />
                  {labelLink(url)}
                </a>
              </li>
            ))}
          </ul>
        ) : null}
        <ProposeSpeakerPhoto speakerId={profile.id} hasPhoto={!!profile.photo} />
      </header>

      <h2 className="mt-6 text-[15px] font-extrabold tracking-tight">Kajian pekan ini</h2>
      {perDay.length ? (
        <div className="mt-2.5 grid gap-4">
          {perDay.map((day) => (
            <section key={day.date} aria-label={dayName(day.day)}>
              <h3 className="text-muted-foreground mb-2 text-xs font-extrabold tracking-wide uppercase">
                {dayName(day.day)}, {formatShortDate(day.date)}
                {day.date === profile.today ? " · Hari ini" : ""}
              </h3>
              <div className="grid gap-2">
                {day.occurrences.map(({ lecture, occurrence: s }) => (
                  <div key={`${lecture.id}-${s.date}`} className="grid gap-1">
                    <Link
                      to="/tempat/$id"
                      params={{ id: lecture.place.id }}
                      className="text-primary-ink flex items-center gap-1 px-1 text-xs font-bold"
                    >
                      <MapPin className="size-3.5 shrink-0" />
                      <span className="truncate">{lecture.place.name}</span>
                      {visitorLocation ? (
                        <span className="text-muted-foreground shrink-0 font-semibold">
                          ·{" "}
                          {formatDistance(distanceMeters(visitorLocation, lecture.place.location))}
                        </span>
                      ) : null}
                      <ChevronRight className="size-3.5 shrink-0" />
                    </Link>
                    <OccurrenceCard
                      lecture={lecture}
                      occurrence={s}
                      placeZone={lecture.place.timeZone}
                      visitorZone={visitorZone}
                    />
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <p className="text-muted-foreground bg-card mt-2.5 rounded-xl border px-3 py-4 text-center text-sm">
          Belum ada kajian pekan ini.
        </p>
      )}
    </main>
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
    <Link to="/cari" aria-label="Kembali ke Cari" className={classes}>
      <ChevronLeft className="size-5" />
    </Link>
  );
}
