import { PRAYER_LABEL } from "@workspace/db/label";
import {
  recurrenceRule,
  recurringIcs,
  occurrenceIcs,
  linkGoogleCalendar,
  type OccurrenceEvent,
  type TimeZone,
} from "@workspace/jadwal";

import { pageUrl } from "@/lib/bagikan";
import { speakerName, type PlaceLecture, type PlaceOccurrence } from "@/lib/tempat";

/** Kajian tanpa daftar Sesi (bentuk yang diterima KartuSesi). */
type BaseLecture = Omit<PlaceLecture, "occurrences">;

/** Tempat secukupnya untuk acara kalender. */
export type CalendarPlace = { name: string; address: string | null; timeZone: TimeZone };

const location = (place: CalendarPlace) => [place.name, place.address].filter(Boolean).join(", ");

/** Acara kalender untuk satu Sesi (Pemateri efektif, jam setelah Perubahan). */
export function occurrenceEvent(
  lecture: BaseLecture,
  occurrence: PlaceOccurrence,
  place: CalendarPlace,
): OccurrenceEvent {
  const url = pageUrl(`/kajian/${lecture.id}`);
  const speakers = occurrence.speakers.map(speakerName).join(", ");
  return {
    uid: `sesi-${lecture.id}-${occurrence.date}@masjid-connect`,
    title: lecture.title,
    description: [
      speakers && `Pemateri: ${speakers}`,
      lecture.topic,
      occurrence.estimate && lecture.timing.kind === "after_prayer"
        ? `Ba'da ${PRAYER_LABEL[lecture.timing.prayer]}, jam perkiraan`
        : null,
      url,
    ]
      .filter(Boolean)
      .join("\n"),
    location: location(place),
    url,
    start: new Date(occurrence.start),
  };
}

/** Kajian ini bisa ditambahkan sebagai acara berulang (Rutin berjam pasti). */
export function canRepeat(lecture: BaseLecture): boolean {
  return recurrenceRule(lecture.pattern, lecture.timing) !== null;
}

export function googleCalendarLink(
  lecture: BaseLecture,
  occurrence: PlaceOccurrence,
  place: CalendarPlace,
) {
  return linkGoogleCalendar(occurrenceEvent(lecture, occurrence, place));
}

export function downloadOccurrenceIcs(
  lecture: BaseLecture,
  occurrence: PlaceOccurrence,
  place: CalendarPlace,
) {
  download(
    `${slug(lecture.title)}-${occurrence.date}`,
    occurrenceIcs(occurrenceEvent(lecture, occurrence, place), new Date()),
  );
}

/** .ics berulang mulai `mulaiDari` (hari ini di Tempat). Pemateri tetap menurut pola. */
export function downloadRecurringIcs(
  lecture: BaseLecture,
  place: CalendarPlace,
  startFrom: string,
) {
  const url = pageUrl(`/kajian/${lecture.id}`);
  const speakers = lecture.speakers.map(speakerName).join(", ");
  const ics = recurringIcs(
    {
      uid: `kajian-${lecture.id}@masjid-connect`,
      title: lecture.title,
      description: [speakers && `Pemateri: ${speakers}`, lecture.topic, url]
        .filter(Boolean)
        .join("\n"),
      location: location(place),
      url,
      pattern: lecture.pattern,
      timing: lecture.timing,
      timeZone: place.timeZone,
      startFrom,
    },
    new Date(),
  );
  if (ics) download(slug(lecture.title), ics);
}

function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "kajian"
  );
}

function download(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name}.ics`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
