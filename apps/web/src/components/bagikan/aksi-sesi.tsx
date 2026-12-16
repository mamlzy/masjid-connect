import { formatTime, localDate } from "@workspace/jadwal";
import { Button, buttonVariants } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { CalendarPlus, Download, Repeat } from "lucide-react";
import { useId, useState } from "react";

import { ShareButton } from "@/components/bagikan/tombol-bagikan";
import { occurrenceDate, pageUrl } from "@/lib/bagikan";
import {
  canRepeat,
  googleCalendarLink,
  downloadRecurringIcs,
  downloadOccurrenceIcs,
  type CalendarPlace,
} from "@/lib/kalender";
import { speakerName, type PlaceLecture, type PlaceOccurrence } from "@/lib/tempat";

type BaseLecture = Omit<PlaceLecture, "occurrences">;

/**
 * Tombol Bagikan dan Kalender untuk satu Sesi. Taruh sebagai `children` KartuSesi (detail
 * Tempat, halaman Kajian) atau di kartu Beranda. Kalender: Google Calendar dan .ics untuk Sesi ini, plus .ics
 * berulang untuk Kajian Rutin berjam pasti. Kajian "ba'da" hanya per Sesi.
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
  /** Tanggal hari ini di Tempat: awal acara berulang. Default: menurut jam perangkat. */
  today?: string;
  /** Tombol lain di depan baris yang sama, misal Rute. */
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
            onClick={() => setOpen((b) => !b)}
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
