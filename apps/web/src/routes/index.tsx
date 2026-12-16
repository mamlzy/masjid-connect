import { keepPreviousData, skipToken, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { nextPrayer, localDate } from "@workspace/jadwal";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { BadgeCheck, LocateFixed, Radio } from "lucide-react";
import type * as React from "react";
import { useState } from "react";

import {
  NearbyOccurrenceCard,
  OccurrenceHighlight,
  type NearbyResult,
  type NearbyOccurrence,
} from "@/components/beranda/kartu-sesi-sekitar";
import { HomeHeader, type DisplayedPrayer } from "@/components/beranda/kepala-beranda";
import { LocationBanner, AskLocation, CityChoice } from "@/components/beranda/pilih-lokasi";
import { Ornament } from "@/components/ornamen";
import { filterFromChip, dayChoices, type Chip } from "@/lib/filter-chip";
import { useVerifiedOnly } from "@/lib/hanya-terverifikasi";
import { locationBannerVisible, locationName, useActiveLocation } from "@/lib/lokasi-aktif";
import { orpc } from "@/lib/orpc";
import { useVisitorZone } from "@/lib/use-lokasi";
import { useNow } from "@/lib/use-sekarang";

export const Route = createFileRoute("/")({ component: Home });

/** Sesi yang dimulai kurang dari ini dianggap masih berlangsung; yang lebih lama dilipat. */
const STILL_RUNNING_MS = 90 * 60_000;

const key = (s: NearbyOccurrence) => `${s.lecture.id}:${s.occurrence.date}`;
const start = (s: NearbyOccurrence) => Date.parse(s.occurrence.start);

function Home() {
  const location = useActiveLocation();
  const now = useNow();
  const [locationPanel, setLocationPanel] = useState(false);

  const [verifiedOnly, setVerifiedOnly] = useVerifiedOnly();
  // Hari yang dipilih; null = hari ini (ikut berganti saat tengah malam).
  const [date, setDate] = useState<string | null>(null);
  const [otherChips, setOtherChips] = useState<ReadonlySet<Chip>>(() => new Set());
  const chip = new Set(otherChips);
  if (verifiedOnly) chip.add("verified");
  const { filter } = filterFromChip(chip);
  const changeChip = (id: Chip) => {
    if (id === "verified") return setVerifiedOnly(!verifiedOnly);
    setOtherChips((old) => {
      const next = new Set(old);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const { data, isPending, isError, refetch } = useQuery(
    orpc.occurrence.nearby.queryOptions({
      input: location.location
        ? { from: location.location, date: date ?? undefined, filter }
        : skipToken,
      placeholderData: keepPreviousData,
      refetchInterval: 60_000,
    }),
  );

  const prayer: DisplayedPrayer | null = !data
    ? null
    : now
      ? toDisplay(nextPrayer(data.center, new Date(now)))
      : toDisplay({ ...data.nextPrayer, at: new Date(data.nextPrayer.at) });

  const locationLabel = location.location
    ? locationName(location.location)
    : location.permission === "checking"
      ? "Mencari lokasi…"
      : null;

  const bannerVisible =
    location.permission === "denied" &&
    now !== null &&
    locationBannerVisible(location.bannerDismissedAt, now);

  return (
    <main className="mx-auto max-w-lg">
      <HomeHeader
        location={locationLabel}
        changeLocation={() => setLocationPanel((open) => !open)}
        prayer={location.location ? prayer : null}
        now={now}
      >
        {locationPanel ? (
          <div className="mt-3.5 grid gap-2 rounded-2xl bg-white/16 p-3 dark:bg-black/16">
            {location.permission === "denied" ? null : (
              <Button
                size="sm"
                variant="secondary"
                className="justify-self-start"
                onClick={() => {
                  location.requestPermission();
                  setLocationPanel(false);
                }}
              >
                <LocateFixed />
                Pakai lokasiku
              </Button>
            )}
            <CityChoice
              city={location.location?.kind === "city" ? location.location.city : null}
              select={(city) => {
                location.selectCity(city);
                setLocationPanel(false);
              }}
            />
          </div>
        ) : null}
      </HomeHeader>

      {bannerVisible ? <LocationBanner close={() => location.dismissBanner(now)} /> : null}

      {!location.location ? (
        location.permission === "checking" ? (
          <Skeleton />
        ) : (
          <AskLocation
            rejected={location.permission === "denied" || location.permission === "failed"}
            requestPermission={location.requestPermission}
            selectCity={location.selectCity}
          />
        )
      ) : isPending ? (
        <Skeleton />
      ) : isError ? (
        <div className="text-muted-foreground mx-4 mt-4 grid justify-items-start gap-2 text-sm">
          Gagal memuat kajian di sekitar.
          <Button size="sm" variant="outline" onClick={() => refetch()}>
            Coba lagi
          </Button>
        </div>
      ) : (
        <HomeContent
          data={data}
          now={now}
          today={now ? localDate(new Date(now), data.center.timeZone) : data.date}
          date={date}
          selectDate={setDate}
          chip={chip}
          changeChip={changeChip}
        />
      )}
    </main>
  );
}

function toDisplay(s: {
  prayer: DisplayedPrayer["prayer"];
  time: string;
  at: Date;
}): DisplayedPrayer {
  return { prayer: s.prayer, time: s.time, at: s.at.getTime() };
}

/** Chip Beranda, dalam urutan tampil. */
const HOME_CHIPS: { id: Chip; label: string; icon?: React.ReactNode }[] = [
  { id: "verified", label: "Terverifikasi", icon: <BadgeCheck /> },
  { id: "morning", label: "Pagi" },
  { id: "afternoon", label: "Siang" },
  { id: "evening", label: "Malam" },
  { id: "women", label: "Khusus muslimah" },
  { id: "live", label: "Live", icon: <Radio /> },
];

function HomeContent({
  data,
  now,
  today,
  date,
  selectDate,
  chip,
  changeChip,
}: {
  data: NearbyResult;
  now: number | null;
  /** Tanggal hari ini di titik pusat. */
  today: string;
  /** Hari yang dipilih; null = hari ini. */
  date: string | null;
  selectDate: (date: string | null) => void;
  chip: ReadonlySet<Chip>;
  changeChip: (id: Chip) => void;
}) {
  const visitorZone = useVisitorZone();
  const [viewPast, setViewPast] = useState(false);
  const days = dayChoices(today);
  const selected = days.find((h) => h.date === (date ?? today)) ?? days[0]!;
  const otherDay = selected.date !== today;

  // Sorotan dari server dipakai sampai jam klien jalan; setelah itu dihitung ulang supaya
  // Sesi yang baru dimulai tidak tetap disorot sampai refetch berikutnya. Hanya hari ini.
  const highlight = otherDay
    ? null
    : now
      ? (data.occurrences.find((s) => !s.occurrence.cancelled && start(s) > now) ?? null)
      : data.highlight;
  const other = data.occurrences.filter((s) => !highlight || key(s) !== key(highlight));
  const alreadyPast = now ? other.filter((s) => start(s) <= now - STILL_RUNNING_MS) : [];
  const list = viewPast ? other : other.filter((s) => !alreadyPast.includes(s));

  return (
    <>
      {highlight ? (
        <>
          <SectionTitle>Sebentar lagi di dekatmu</SectionTitle>
          <OccurrenceHighlight item={highlight} visitorZone={visitorZone} />
        </>
      ) : null}

      <SectionTitle
        link={
          <Link to="/peta" className="text-primary-ink text-xs font-bold">
            Lihat peta
          </Link>
        }
      >
        {otherDay ? `${selected.label} di sekitarmu` : "Hari ini di sekitarmu"}
      </SectionTitle>
      <div className="grid gap-2 pb-2.5">
        <ChipRow label="Pilih hari">
          {days.map((h) => (
            <ChipButton
              key={h.date}
              active={h.date === selected.date}
              onClick={() => selectDate(h.date === today ? null : h.date)}
            >
              {h.label}
            </ChipButton>
          ))}
        </ChipRow>
        <ChipRow label="Saring kajian">
          {HOME_CHIPS.map((c) => (
            <ChipButton key={c.id} active={chip.has(c.id)} onClick={() => changeChip(c.id)}>
              {c.icon}
              {c.label}
            </ChipButton>
          ))}
        </ChipRow>
      </div>
      <div className="mx-4 grid gap-2.5 pb-4">
        {alreadyPast.length ? (
          <button
            type="button"
            onClick={() => setViewPast((v) => !v)}
            className="text-muted-foreground justify-self-start text-xs font-semibold underline-offset-4 hover:underline"
          >
            {viewPast
              ? "Sembunyikan yang sudah lewat"
              : `Lihat ${alreadyPast.length} kajian yang sudah lewat`}
          </button>
        ) : null}
        {list.map((s) => (
          <NearbyOccurrenceCard
            key={key(s)}
            item={s}
            inProgress={
              now !== null &&
              !s.occurrence.cancelled &&
              start(s) <= now &&
              start(s) > now - STILL_RUNNING_MS
            }
          />
        ))}
        {!list.length && !highlight ? (
          <Empty day={otherDay ? selected.label.toLowerCase() : "hari ini"} />
        ) : null}
        {!list.length && highlight ? (
          <p className="text-muted-foreground text-center text-xs">
            Tidak ada kajian lain hari ini.
          </p>
        ) : null}
      </div>
    </>
  );
}

function SectionTitle({ children, link }: { children: React.ReactNode; link?: React.ReactNode }) {
  return (
    <div className="mx-4 mt-[18px] mb-2.5 flex items-baseline justify-between">
      <h2 className="text-[15px] font-extrabold tracking-tight">{children}</h2>
      {link}
    </div>
  );
}

/** Satu baris chip yang bisa digeser ke samping (HP). */
function ChipRow({ label, children }: { label: string; children: React.ReactNode }) {
  // min-w-0: lebar minimum bawaan fieldset (min-content) membuat baris tidak bisa digeser.
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">{label}</legend>
      <div className="flex [scrollbar-width:none] gap-1.5 overflow-x-auto px-4">{children}</div>
    </fieldset>
  );
}

function ChipButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-3 text-xs font-semibold whitespace-nowrap transition-colors [&>svg]:size-3.5",
        active
          ? "bg-primary text-primary-foreground border-transparent"
          : "bg-card text-foreground border-border",
      )}
    >
      {children}
    </button>
  );
}

function Empty({ day }: { day: string }) {
  return (
    <div className="bg-card relative grid justify-items-center gap-2 overflow-hidden rounded-xl border px-4 py-8 text-center">
      <Ornament className="text-primary opacity-[0.07]" />
      <p className="relative text-sm font-bold">Belum ada kajian {day} di sekitarmu</p>
      <Link to="/peta" className="text-primary-ink relative text-xs font-bold">
        Cari di peta
      </Link>
    </div>
  );
}

function Skeleton() {
  return (
    <div aria-busy className="mx-4 mt-[18px] grid gap-2.5">
      <span className="sr-only">Memuat…</span>
      <div className="bg-secondary h-4 w-40 animate-pulse rounded" />
      <div className="bg-card h-44 animate-pulse rounded-xl border" />
      <div className="bg-card h-24 animate-pulse rounded-xl border" />
      <div className="bg-card h-24 animate-pulse rounded-xl border" />
    </div>
  );
}
