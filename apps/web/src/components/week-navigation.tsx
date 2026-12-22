import { addDays, dayName, formatDayMonth, type Day, type LocalDate } from "@workspace/schedule";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

import { formatShortDate } from "@/lib/place";
import { dayElementId, weekParam, type WeekDay } from "@/lib/week";

const weekRange = (week: WeekDay[]) =>
  `${formatShortDate(week[0]!.date)} – ${formatShortDate(week[6]!.date)}`;

/**
 * Week header: the shown week's date range above the page's own heading (`children`), with
 * previous/next buttons and, away from the current week, a way back to it.
 */
export function WeekNavigation({
  week,
  today,
  label,
  onOpen,
  children,
}: {
  week: WeekDay[];
  today: LocalDate;
  /** Text before the date range. */
  label?: string;
  /** Gets the `date` input of the week to open; undefined = the current week. */
  onOpen: (date: LocalDate | undefined) => void;
  children: ReactNode;
}) {
  const start = week[0]!.date;
  const isCurrent = weekParam(start, today) === undefined;
  return (
    <div className="relative flex items-end justify-between gap-2">
      <div className="min-w-0">
        <p className="text-muted-foreground text-xs font-semibold" aria-live="polite">
          {label ? `${label} · ` : null}
          {weekRange(week)}
        </p>
        {children}
      </div>
      <div className="flex shrink-0 gap-1">
        {isCurrent ? null : (
          <Button variant="soft" size="sm" onClick={() => onOpen(undefined)}>
            Pekan ini
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Pekan sebelumnya"
          onClick={() => onOpen(weekParam(addDays(start, -7), today))}
        >
          <ChevronLeft />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Pekan berikutnya"
          onClick={() => onOpen(weekParam(addDays(start, 7), today))}
        >
          <ChevronRight />
        </Button>
      </div>
    </div>
  );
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

/** Monday to Sunday as tabs with their dates; a dot marks days with an Occurrence. */
export function DayTabs({
  week,
  today,
  selected,
  occurrenceDates,
  onSelect,
  className,
}: {
  week: WeekDay[];
  today: LocalDate;
  selected: LocalDate;
  occurrenceDates: ReadonlySet<LocalDate>;
  onSelect: (date: LocalDate) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label="Hari"
      className={cn("relative mt-3 grid grid-cols-7 gap-1", className)}
    >
      {week.map(({ date, day }) => {
        const active = date === selected;
        return (
          <button
            key={date}
            id={dayElementId(date)}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={`${dayName(day)} ${formatShortDate(date)}${date === today ? " (hari ini)" : ""}`}
            onClick={() => onSelect(date)}
            className={cn(
              "text-muted-foreground relative grid justify-items-center gap-0.5 rounded-[14px] py-1.5 text-[10.5px] font-semibold",
              active && "bg-primary text-primary-foreground",
            )}
          >
            {SHORT_DAYS[day]}
            <b className={cn("text-foreground text-[15px]", active && "text-primary-foreground")}>
              {Number(date.slice(8))}
            </b>
            {occurrenceDates.has(date) && !active ? (
              <span aria-hidden className="bg-primary absolute bottom-1 size-1 rounded-full" />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** Empty state for a week without Occurrences, with a shortcut to the next one if there is one. */
export function EmptyWeek({
  week,
  today,
  nextOccurrenceDate,
  onOpen,
}: {
  week: WeekDay[];
  today: LocalDate;
  nextOccurrenceDate: LocalDate | null;
  /** Gets the `date` input of the next Occurrence's week, and its day. */
  onOpen: (date: LocalDate | undefined, day: LocalDate) => void;
}) {
  const isCurrent = weekParam(week[0]!.date, today) === undefined;
  return (
    <div className="text-muted-foreground bg-card grid justify-items-center gap-2.5 rounded-xl border px-3 py-4 text-center text-sm">
      <p>{isCurrent ? "Belum ada kajian pekan ini." : `Belum ada kajian di ${weekRange(week)}.`}</p>
      {nextOccurrenceDate ? (
        <Button
          variant="soft"
          size="sm"
          onClick={() => onOpen(weekParam(nextOccurrenceDate, today), nextOccurrenceDate)}
        >
          Berikutnya: {formatDayMonth(nextOccurrenceDate)}
          <ChevronRight />
        </Button>
      ) : null}
    </div>
  );
}

/** Shown when a week could not be loaded and the page fell back to the current week. */
export function WeekError({ onRetry }: { onRetry: () => void }) {
  return (
    <p role="alert" className="text-destructive mt-2 flex items-center gap-2 text-xs">
      Pekan itu gagal dimuat.
      <Button variant="ghost" size="sm" onClick={onRetry}>
        Coba lagi
      </Button>
    </p>
  );
}
