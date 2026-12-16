import { formatTime, localDate } from "@workspace/schedule";
import { Button, buttonVariants } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { CalendarPlus, Download, Repeat } from "lucide-react";
import { useId, useState } from "react";

import { ShareButton } from "@/components/share/share-button";
import {
  canRepeat,
  googleCalendarLink,
  downloadRecurringIcs,
  downloadOccurrenceIcs,
  type CalendarPlace,
} from "@/lib/calendar";
import { speakerName, type PlaceLecture, type PlaceOccurrence } from "@/lib/place";
import { occurrenceDate, pageUrl } from "@/lib/share";

type BaseLecture = Omit<PlaceLecture, "occurrences">;

/**
 * Share and Calendar buttons for one Occurrence. Put them as OccurrenceCard `children` (Place
 * Detail, Lecture page) or in a Home card. Calendar: Google Calendar and .ics for this
 * Occurrence, plus a recurring .ics for a Recurring Lecture with a fixed time. A "ba'da"
 * Lecture is per Occurrence only.
 */
export function OccurrenceActions({
  lecture,
  occurrence,
  place,
  today,
  before,
  rowClass = "flex gap-1.5 [&>*]:flex-1",
  buttonClass,
}: {
  lecture: BaseLecture;
  occurrence: PlaceOccurrence;
  place: CalendarPlace;
  /** Today's date at the Place: start of the recurring event. Default: from the device clock. */
  today?: string;
  /** Other buttons at the start of the same row, e.g. directions. */
  before?: React.ReactNode;
  rowClass?: string;
  buttonClass?: string;
}) {
  const [open, setOpen] = useState(false);
  const idPanel = useId();

  const content = () => {
    const time = `${occurrence.estimate ? "~" : ""}${formatTime(occurrence.startTime, place.timeZone)}`;
    const speakers = occurrence.speakers.map(speakerName).join(", ");
    return {
      title: lecture.title,
      text: [`*${lecture.title}*`, speakers, `${occurrenceDate(occurrence)} · ${time}`, place.name]
        .filter(Boolean)
        .join("\n"),
      url: pageUrl(`/kajian/${lecture.id}`),
    };
  };

  return (
    <div className="grid gap-1.5">
      <div className={rowClass}>
        {before}
        <ShareButton shareContent={content} variant="soft" size="sm" className={buttonClass} />
        {occurrence.cancelled ? null : (
          <Button
            type="button"
            variant={open ? "secondary" : "outline"}
            size="sm"
            className={buttonClass}
            aria-expanded={open}
            aria-controls={idPanel}
            onClick={() => setOpen((wasOpen) => !wasOpen)}
          >
            <CalendarPlus />
            Kalender
          </Button>
        )}
      </div>
      {open && !occurrence.cancelled ? (
        <div id={idPanel} className="bg-secondary grid gap-1 rounded-[10px] p-1.5">
          <a
            href={googleCalendarLink(lecture, occurrence, place)}
            target="_blank"
            rel="noreferrer"
            className={choice}
          >
            <CalendarPlus />
            Google Calendar · {occurrenceDate(occurrence)}
          </a>
          <button
            type="button"
            className={choice}
            onClick={() => downloadOccurrenceIcs(lecture, occurrence, place)}
          >
            <Download />
            Unduh .ics · {occurrenceDate(occurrence)}
          </button>
          {canRepeat(lecture) ? (
            <button
              type="button"
              className={choice}
              onClick={() =>
                downloadRecurringIcs(lecture, place, today ?? localDate(new Date(), place.timeZone))
              }
            >
              <Repeat />
              Unduh .ics berulang (semua Sesi)
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const choice = cn(
  buttonVariants({ variant: "ghost", size: "sm" }),
  "bg-card h-9 justify-start font-semibold",
);
