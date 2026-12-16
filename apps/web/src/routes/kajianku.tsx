import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  formatTime,
  prayerSchedule,
  instantToLocalTime,
  dayName,
  timeGroupName,
  buildMyLectures,
  addDays,
  localDate,
  type Day,
  type TimeGroup,
  type PrayerName,
  type TimeZone,
} from "@workspace/schedule";
import { Badge } from "@workspace/ui/components/badge";
import { Button, buttonVariants } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { Check, ChevronLeft, ChevronRight, CloudOff, MapPin } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { FollowButton } from "@/components/follow-button";
import { Ornament } from "@/components/ornamen";
import { OccurrenceCard } from "@/components/place/occurrence-card";
import { SpeakerAvatar } from "@/components/speaker-avatar";
import { signInWithGoogle } from "@/lib/auth-client";
import { savedWeek } from "@/lib/offline";
import { saveMyLectures, type OfflineMyLecturesData } from "@/lib/offline-store";
import { orpc, type Outputs } from "@/lib/orpc";
import { formatShortDate, speakerName } from "@/lib/place";
import { useVisitorZone } from "@/lib/use-location";
import { useMyLecturesOffline } from "@/lib/use-my-lectures-offline";

type MyLectures = Outputs["myLectures"]["week"];
type MyLecturesDay = MyLectures["days"][number];
type MyLecturesGroup = MyLecturesDay["groups"][number];
type MyLecturesOccurrence = MyLecturesGroup["occurrences"][number];

const myLecturesWeek = (date?: string) =>
  orpc.myLectures.week.queryOptions({ input: date ? { date } : {} });

export const Route = createFileRoute("/kajianku")({
  loader: async ({ context }) => {
    const me = await context.queryClient
      .ensureQueryData(orpc.profile.me.queryOptions())
      .catch(() => null);
    if (!me) return;
    await Promise.all([
      context.queryClient.prefetchQuery(myLecturesWeek()),
      context.queryClient.prefetchQuery(orpc.follow.list.queryOptions()),
    ]);
  },
  head: () => ({ meta: [{ title: "Kajianku · Masjid Connect" }] }),
  component: MyLecturesPage,
});

function MyLecturesPage() {
  const { view, stored, setStored } = useMyLecturesOffline();
  switch (view) {
    case "loading":
      return null;
    case "signedOut":
      return <NotSignedIn />;
    case "online":
      return <Timeline stored={stored} onSave={setStored} />;
    case "offline":
      return <Timeline offline stored={stored} />;
  }
}

const SHORT_DAYS: Record<Day, string> = {
  monday: "Sen",
  tuesday: "Sel",
  wednesday: "Rab",
  thursday: "Kam",
  friday: "Jum",
  saturday: "Sab",
  sunday: "Ahd",
};

/**
 * Online: live `myLectures.week`, and the four-week `myLectures.offline` data is stored for
 * later. Offline (or when the live request keeps failing): the week is rebuilt from the
 * stored data with the same `buildMyLectures` the server uses, and marked as offline.
 */
function Timeline({
  offline = false,
  stored,
  onSave,
}: {
  offline?: boolean;
  stored: OfflineMyLecturesData | null;
  onSave?: (data: OfflineMyLecturesData) => void;
}) {
  const [date, setDate] = useState<string>();
  const week = useQuery({
    ...myLecturesWeek(date),
    placeholderData: keepPreviousData,
    enabled: !offline,
  });
  const { data: followedOnline } = useQuery({
    ...orpc.follow.list.queryOptions(),
    enabled: !offline,
  });
  useSaveOffline(!offline, onSave);
  const [choice, setChoice] = useState<string>();
  const minutes = Math.floor(useNow(undefined) / 60_000);

  const failed = week.failureCount > 0 || week.fetchStatus === "paused";
  const fromStorage = stored && (offline || failed) ? stored : null;
  const arranged = useMemo(() => {
    // Device clock (ticks each minute); 0 only before the first tick after mount.
    if (!fromStorage || !minutes) return null;
    const nowInstant = new Date(minutes * 60_000);
    const select = date ?? localDate(nowInstant, "WIB");
    return {
      exists: savedWeek(fromStorage.range, select),
      data: buildMyLectures(fromStorage, { nowInstant, date }),
    };
  }, [fromStorage, date, minutes]);

  const data = arranged?.data ?? week.data;
  const nowAt = useNow(data?.now);
  if (!data) return null;
  const followed = fromStorage
    ? { speakers: fromStorage.followedSpeakers, places: fromStorage.followedPlaces }
    : followedOnline;
  const thisWeek = !date;
  const day =
    data.days.find((weekDay) => weekDay.date === choice) ??
    data.days.find((weekDay) => weekDay.date === data.today) ??
    data.days[0]!;
  const empty = followed && !followed.speakers.length && !followed.places.length;
  const start = data.days[0]!.date;
  const changeWeek = (n: number) => {
    const next = addDays(start, n * 7);
    setDate(next);
    setChoice(next);
  };

  return (
    <main className="mx-auto max-w-lg">
      <header className="bg-background text-foreground sticky top-0 z-10 overflow-hidden px-4 pt-6 pb-3">
        <Ornament className="text-primary" />
        <div className="relative flex items-end justify-between gap-2">
          <div>
            <p className="text-muted-foreground text-xs font-semibold">
              Kajianku · {formatShortDate(start)} – {formatShortDate(data.days[6]!.date)}
            </p>
            <h1 className="text-2xl font-extrabold tracking-tight">
              {thisWeek ? "Kajian pekan ini" : "Kajian sepekan"}
            </h1>
          </div>
          <div className="flex gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Pekan sebelumnya"
              onClick={() => changeWeek(-1)}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Pekan berikutnya"
              onClick={() => changeWeek(1)}
            >
              <ChevronRight />
            </Button>
          </div>
        </div>
        {fromStorage ? <OfflineMarker createdAt={fromStorage.createdAt} /> : null}
        <div role="tablist" aria-label="Hari" className="relative mt-3 grid grid-cols-7 gap-1">
          {data.days.map((weekDay) => {
            const active = weekDay.date === day.date;
            const hasOccurrence = weekDay.groups.length > 0;
            return (
              <button
                key={weekDay.date}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`${dayName(weekDay.day)} ${formatShortDate(weekDay.date)}`}
                onClick={() => setChoice(weekDay.date)}
                className={cn(
                  "text-muted-foreground relative grid justify-items-center gap-0.5 rounded-[14px] py-1.5 text-[10.5px] font-semibold",
                  active && "bg-primary text-primary-foreground",
                )}
              >
                {SHORT_DAYS[weekDay.day]}
                <b
                  className={cn("text-foreground text-[15px]", active && "text-primary-foreground")}
                >
                  {Number(weekDay.date.slice(8))}
                </b>
                {weekDay.date === data.today ? <span className="sr-only">(hari ini)</span> : null}
                {hasOccurrence && !active ? (
                  <span aria-hidden className="bg-primary absolute bottom-1 size-1 rounded-full" />
                ) : null}
              </button>
            );
          })}
        </div>
      </header>

      <div role="tabpanel" className="pt-1.5">
        {arranged && !arranged.exists ? (
          <p className="text-muted-foreground bg-card mx-4 rounded-xl border px-3 py-4 text-center text-sm">
            Pekan ini belum tersimpan untuk dibuka offline.
          </p>
        ) : empty ? (
          <NotFollowing />
        ) : day.groups.length ? (
          <TimelineDay day={day} today={data.today} nowInstant={nowAt} offline={!!fromStorage} />
        ) : (
          <p className="text-muted-foreground bg-card mx-4 rounded-xl border px-3 py-4 text-center text-sm">
            Tidak ada kajian yang kamu ikuti di hari {dayName(day.day)}.
          </p>
        )}
      </div>

      {followedOnline && !fromStorage && !empty ? (
        <FollowingList followed={followedOnline} />
      ) : null}
    </main>
  );
}

const PRAYER_GROUPS: Record<TimeGroup, PrayerName | null> = {
  fajr: "fajr",
  morning: null,
  asr: "asr",
  maghrib: "maghrib",
  isha: "isha",
};

const startMs = (occurrence: MyLecturesOccurrence) => Date.parse(occurrence.occurrence.start);

function TimelineDay({
  day,
  today,
  nowInstant,
  offline,
}: {
  day: MyLecturesDay;
  today: string;
  nowInstant: number;
  offline: boolean;
}) {
  const visitorZone = useVisitorZone();
  // Next group: the first with an Occurrence that hasn't started, for today only.
  const next =
    day.date === today
      ? day.groups.find((group) =>
          group.occurrences.some((occurrence) => startMs(occurrence) > nowInstant),
        )
      : undefined;

  return (
    <>
      {day.groups.map((group) => {
        const past = group.occurrences.every((occurrence) => startMs(occurrence) <= nowInstant);
        const continues = group === next;
        const nextOccurrence = continues
          ? group.occurrences.find((occurrence) => startMs(occurrence) > nowInstant)
          : undefined;
        return (
          <section
            key={group.timing}
            className="mx-4 mb-4"
            aria-label={timeGroupName(group.timing)}
          >
            <div className="mb-2 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-[13.5px] font-extrabold">
                <i
                  aria-hidden
                  className={cn("size-2 rounded-full", past ? "bg-border" : "bg-primary")}
                />
                {timeGroupName(group.timing)}
              </h2>
              {nextOccurrence ? (
                <Badge>{timeLeft(startMs(nextOccurrence) - nowInstant)}</Badge>
              ) : (
                <PrayerTimeRow group={group} date={day.date} visitorZone={visitorZone} />
              )}
            </div>
            <div
              className={cn(
                "ml-[3px] grid gap-2 border-l-2 pl-3.5",
                continues ? "border-primary" : "border-border",
              )}
            >
              {group.occurrences.map((occurrence) => (
                <OccurrenceCard
                  key={`${occurrence.lecture.id}-${occurrence.occurrence.date}`}
                  lecture={occurrence.lecture}
                  occurrence={occurrence.occurrence}
                  placeZone={occurrence.place.timeZone}
                  visitorZone={visitorZone}
                  place={occurrence.place}
                  className={cn(past && "opacity-75")}
                >
                  {offline ? (
                    occurrence.attended ? (
                      <Badge variant="outline" className="mt-1">
                        <Check /> Hadir
                      </Badge>
                    ) : null
                  ) : startMs(occurrence) <= nowInstant && !occurrence.occurrence.cancelled ? (
                    <AttendButton occurrence={occurrence} />
                  ) : null}
                </OccurrenceCard>
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}

/** The group's prayer time at the Place of its first Occurrence (no time for morning–noon). */
function PrayerTimeRow({
  group,
  date,
  visitorZone,
}: {
  group: MyLecturesGroup;
  date: string;
  visitorZone: TimeZone | null;
}) {
  const prayer = PRAYER_GROUPS[group.timing];
  const place = group.occurrences[0]?.place;
  if (!prayer || !place) return null;
  const { time } = prayerSchedule({ ...place.location, timeZone: place.timeZone }, date)[prayer];
  return (
    <span className="text-muted-foreground text-xs font-bold">
      {formatTime(time, place.timeZone, visitorZone)}
    </span>
  );
}

/** Subtle marker: what is shown comes from the stored offline data. */
function OfflineMarker({ createdAt }: { createdAt: string }) {
  const zone = useVisitorZone() ?? "WIB";
  const savedAt = new Date(createdAt);
  return (
    <p className="text-muted-foreground relative mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold">
      <CloudOff aria-hidden className="size-3.5" />
      Offline · data {formatShortDate(localDate(savedAt, zone))},{" "}
      {instantToLocalTime(savedAt, zone)}
    </p>
  );
}

/** Online: fetch the four-week offline data and store it for this User. */
function useSaveOffline(active: boolean, onSave?: (data: OfflineMyLecturesData) => void) {
  const { data } = useQuery({
    ...orpc.myLectures.offline.queryOptions(),
    enabled: active,
    staleTime: 5 * 60_000,
  });
  useEffect(() => {
    if (!data) return;
    saveMyLectures(data).then(
      () => onSave?.(data),
      (error: unknown) => console.warn("Failed to store offline My Lectures data", error),
    );
  }, [data, onSave]);
}

function AttendButton({ occurrence }: { occurrence: MyLecturesOccurrence }) {
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: orpc.myLectures.key() }),
      queryClient.invalidateQueries({ queryKey: orpc.attendance.key() }),
    ]);
  const recordAttendance = useMutation(
    orpc.attendance.record.mutationOptions({ onSuccess: refresh }),
  );
  const cancelAttendance = useMutation(
    orpc.attendance.cancel.mutationOptions({ onSuccess: refresh }),
  );
  const input = { lectureId: occurrence.lecture.id, date: occurrence.occurrence.date };
  const failed = recordAttendance.error ?? cancelAttendance.error;

  return (
    <div className="mt-1 grid gap-1">
      <Button
        variant={occurrence.attended ? "default" : "soft"}
        aria-pressed={occurrence.attended}
        disabled={recordAttendance.isPending || cancelAttendance.isPending}
        onClick={() => (occurrence.attended ? cancelAttendance : recordAttendance).mutate(input)}
      >
        <Check />
        {occurrence.attended ? "Hadir" : "Saya hadir"}
      </Button>
      {failed ? <p className="text-destructive text-xs">{failed.message}</p> : null}
    </div>
  );
}

function FollowingList({ followed }: { followed: Outputs["follow"]["list"] }) {
  return (
    <section className="mx-4 mt-6 grid gap-2.5">
      <h2 className="text-[15px] font-extrabold tracking-tight">Yang kamu ikuti</h2>
      <ul className="bg-card shadow-soft divide-border divide-y rounded-xl border">
        {followed.places.map((place) => (
          <li key={place.id} className="flex items-center gap-2.5 px-3 py-2.5">
            <span className="bg-primary-soft text-primary-ink grid size-8 shrink-0 place-items-center rounded-full">
              <MapPin className="size-4" />
            </span>
            <Link
              to="/tempat/$id"
              params={{ id: place.id }}
              className="min-w-0 flex-1 truncate text-sm font-bold hover:underline"
            >
              {place.name}
            </Link>
            <FollowButton kind="place" id={place.id} size="sm" />
          </li>
        ))}
        {followed.speakers.map((speaker) => (
          <li key={speaker.id} className="flex items-center gap-2.5 px-3 py-2.5">
            <SpeakerAvatar gender={speaker.gender} className="size-8" />
            <span className="min-w-0 flex-1 truncate text-sm font-bold">
              {speakerName(speaker)}
            </span>
            <FollowButton kind="speaker" id={speaker.id} size="sm" />
          </li>
        ))}
      </ul>
    </section>
  );
}

function NotFollowing() {
  return (
    <div className="bg-card text-primary relative mx-4 mt-4 grid justify-items-center gap-2 overflow-hidden rounded-xl border px-5 py-10 text-center">
      <Ornament />
      <p className="text-foreground relative font-extrabold">Belum ada yang kamu ikuti</p>
      <p className="text-muted-foreground relative text-sm">
        Ikuti Pemateri atau Tempat, Sesi-nya muncul di sini.
      </p>
      <Link to="/peta" className={buttonVariants({ className: "relative mt-2" })}>
        Cari di Peta
      </Link>
    </div>
  );
}

function NotSignedIn() {
  const [busy, setBusy] = useState(false);
  return (
    <main className="mx-auto max-w-lg px-4 pt-6">
      <h1 className="text-2xl font-extrabold tracking-tight">Kajianku</h1>
      <div className="bg-card text-primary relative mt-5 grid justify-items-center gap-2 overflow-hidden rounded-xl border px-5 py-10 text-center">
        <Ornament />
        <p className="text-foreground relative font-extrabold">
          Masuk untuk melihat kajian yang kamu ikuti
        </p>
        <p className="text-muted-foreground relative text-sm">
          Ikuti Pemateri atau Tempat, lalu catat Kehadiranmu.
        </p>
        <Button
          className="relative mt-2"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void signInWithGoogle().finally(() => setBusy(false));
          }}
        >
          Masuk dengan Google
        </Button>
      </div>
    </main>
  );
}

/** "45 menit lagi", "2 jam lagi". */
function timeLeft(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  return minutes < 60 ? `${minutes} menit lagi` : `${Math.round(minutes / 60)} jam lagi`;
}

/**
 * Current time (ms) to tell which Occurrences have started. First the server's clock
 * (so SSR and hydration match), then the device clock, updated every minute.
 */
function useNow(start: string | undefined): number {
  const [nowInstant, setNow] = useState<number | null>(null);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    const first = setTimeout(() => setNow(Date.now()), 0);
    return () => {
      clearInterval(id);
      clearTimeout(first);
    };
  }, []);
  return nowInstant ?? (start ? Date.parse(start) : 0);
}
