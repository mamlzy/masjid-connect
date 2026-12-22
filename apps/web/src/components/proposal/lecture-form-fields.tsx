import { AUDIENCE_LABEL } from "@workspace/db/label";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@workspace/ui/components/field";
import { Input } from "@workspace/ui/components/input";
import { Textarea } from "@workspace/ui/components/textarea";

import type { Audience, FieldErrors, LectureFields } from "@/lib/lecture-proposal";
import type { PosterColumn } from "@/lib/poster";

import { CheckMark } from "./fill-from-poster";
import { Choice, ScheduleFields } from "./schedule-fields";
import { SpeakerPicker } from "./speaker-picker";

const NOTHING_UNCERTAIN: ReadonlySet<PosterColumn> = new Set();

/** Every field of a Lecture except its Place: for a new one, an Edit Proposal or a correction. */
export function LectureFormFields({
  fields,
  errors,
  today,
  update,
  speakersLabel = "Pemateri tetap",
  uncertain = NOTHING_UNCERTAIN,
}: {
  fields: LectureFields;
  errors: FieldErrors;
  /** Today's date at the Place. */
  today: string;
  update: (partial: Partial<LectureFields>) => void;
  speakersLabel?: string;
  /** Columns read from a poster with doubt: they get a "check this" marker. */
  uncertain?: ReadonlySet<PosterColumn>;
}) {
  const mark = (column: PosterColumn) => <CheckMark visible={uncertain.has(column)} />;
  return (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="title">Judul{mark("title")}</FieldLabel>
        <Input
          id="title"
          placeholder="Misal: Kajian Tafsir Juz 'Amma"
          value={fields.title}
          aria-invalid={errors.title ? true : undefined}
          onValueChange={(title) => update({ title })}
        />
        <FieldError>{errors.title}</FieldError>
      </Field>
      <ScheduleFields
        fields={fields}
        errors={errors}
        today={today}
        update={update}
        mark={{ pattern: mark("pattern"), timing: mark("timing") }}
      />
      <FieldSet>
        <FieldLegend>
          {speakersLabel}
          {mark("speakers")}
        </FieldLegend>
        <SpeakerPicker
          value={fields.speakers}
          onChange={(speakers) => update({ speakers })}
          errors={errors}
        />
      </FieldSet>
      <FieldSet>
        <FieldLegend>Lainnya (opsional)</FieldLegend>
        <Field>
          <FieldLabel htmlFor="topic">Tema atau kitab{mark("topic")}</FieldLabel>
          <Input
            id="topic"
            placeholder="Misal: Riyadhus Shalihin"
            value={fields.topic}
            onValueChange={(topic) => update({ topic })}
          />
        </Field>
        <Choice
          label="Audiens"
          selected={fields.audience}
          options={AUDIENCE_LABEL}
          onChange={(audience: Audience) => update({ audience })}
        />
        <Field>
          <FieldLabel htmlFor="livestream-url">Link live{mark("livestreamUrl")}</FieldLabel>
          <Input
            id="livestream-url"
            type="url"
            inputMode="url"
            placeholder="https://youtube.com/…"
            value={fields.livestreamUrl}
            aria-invalid={errors.livestreamUrl ? true : undefined}
            onValueChange={(livestreamUrl) => update({ livestreamUrl })}
          />
          <FieldError>{errors.livestreamUrl}</FieldError>
        </Field>
        <Field>
          <FieldLabel htmlFor="notes">Catatan</FieldLabel>
          <Textarea
            id="notes"
            placeholder="Misal: khusus pekan pertama di lantai 2"
            value={fields.notes}
            onChange={(e) => update({ notes: e.target.value })}
          />
        </Field>
      </FieldSet>
    </FieldGroup>
  );
}
