import { PRAYER_LABEL } from "@workspace/db/label";
import type { PrayerName } from "@workspace/schedule";
import { ChevronDown, MapPin } from "lucide-react";
import type * as React from "react";

import { Ornament } from "@/components/ornamen";
import { formatCountdown } from "@/lib/use-now";

export type DisplayedPrayer = { prayer: PrayerName; time: string; at: number };

/** Home header, variant A: location, greeting, and the next prayer card. */
export function HomeHeader({
  location,
  changeLocation,
  prayer,
  now,
  children,
}: {
  /** Name of the active location, or null when there is none yet. */
  location: string | null;
  changeLocation: () => void;
  prayer: DisplayedPrayer | null;
  now: number | null;
  /** Extra panel inside the header (the city picker). */
  children?: React.ReactNode;
}) {
  return (
    <header className="bg-primary text-primary-foreground relative overflow-hidden rounded-b-[28px] px-[18px] pt-[max(0.75rem,env(safe-area-inset-top))] pb-[22px]">
      <Ornament className="text-white" />
      <div className="relative">
        <button
          type="button"
          onClick={changeLocation}
          className="-mx-1 flex items-center gap-1 rounded-md px-1 py-0.5 text-xs font-semibold opacity-85 hover:opacity-100 focus-visible:ring-2 focus-visible:ring-current/40 focus-visible:outline-none"
        >
          <MapPin className="size-3.5" />
          {location ?? "Pilih lokasi"}
          <ChevronDown className="size-3.5" />
          <span className="sr-only">(ganti lokasi)</span>
        </button>
        <h1 className="mt-2 mb-3.5 text-[21px] font-extrabold tracking-tight">
          Assalamu&apos;alaikum
        </h1>
        {prayer ? (
          <div className="flex items-center justify-between rounded-2xl bg-white/16 px-3.5 py-2.5 dark:bg-black/16">
            <div>
              <div className="text-[11px] font-semibold opacity-85">Sholat berikutnya</div>
              <b className="text-lg">
                {PRAYER_LABEL[prayer.prayer]} {prayer.time}
              </b>
            </div>
            {now ? (
              <div className="text-right text-xs font-bold">
                {formatCountdown(prayer.at - now)}
                <br />
                <span className="font-medium opacity-80">lagi</span>
              </div>
            ) : null}
          </div>
        ) : null}
        {children}
      </div>
    </header>
  );
}
