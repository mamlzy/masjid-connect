import { EXCEPTION_DAY_LIMIT, addDays } from "@workspace/schedule";

import { newSpeakerGender, type FieldErrors, type SpeakerField } from "@/lib/lecture-proposal";
import type { Inputs } from "@/lib/orpc";
import type { PlaceOccurrence } from "@/lib/place";

export type ExceptionKind = PlaceOccurrence["exceptions"][number]["kind"];

export interface ExceptionFields {
  kind: ExceptionKind;
  speakers: SpeakerField[];
  time: string;
}

/**
 * The "Ada perubahan?" button is only for Occurrences in the next 30 days that haven't started.
 * The server checks again (`occurrenceEditable`); this only keeps the button from showing in vain.
 */
export function occurrenceRecordable(
  occurrence: PlaceOccurrence,
  today: string,
  now: number,
): boolean {
  return (
    occurrence.date >= today &&
    occurrence.date <= addDays(today, EXCEPTION_DAY_LIMIT) &&
    Date.parse(occurrence.start) > now
  );
}

/** Message per field, same rules as the server. Keys `time` and `speakers.*` (SpeakerPicker). */
export function validateException(fields: ExceptionFields): FieldErrors & { time?: string } {
  const wrong: FieldErrors & { time?: string } = {};
  if (fields.kind === "time_changed" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(fields.time)) {
    wrong.time = "Isi jam baru";
  }
  if (fields.kind === "speaker_changed") {
    for (const speaker of fields.speakers) {
      if (speaker.kind !== "new") continue;
      if (!speaker.name.trim()) wrong[`speakers.${speaker.key}.name`] = "Nama Pemateri wajib diisi";
      if (!newSpeakerGender(speaker)) wrong[`speakers.${speaker.key}.gender`] = "Pilih gender";
    }
  }
  return wrong;
}

export function toExceptionInput(
  lectureId: string,
  date: string,
  fields: ExceptionFields,
): Inputs["exception"]["record"] {
  switch (fields.kind) {
    case "cancelled":
      return { lectureId, date, kind: "cancelled" };
    case "time_changed":
      return { lectureId, date, kind: "time_changed", time: fields.time };
    case "speaker_changed":
      return {
        lectureId,
        date,
        kind: "speaker_changed",
        speakers: fields.speakers.map((speaker) =>
          speaker.kind === "existing"
            ? { id: speaker.id }
            : {
                new: {
                  name: speaker.name.trim(),
                  honorific: speaker.honorific.trim() || undefined,
                  gender: newSpeakerGender(speaker) ?? undefined,
                  alias: speaker.alias
                    .split(",")
                    .map((a) => a.trim())
                    .filter(Boolean),
                },
              },
        ),
      };
  }
}
