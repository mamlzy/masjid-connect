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

import { Choice, ScheduleFields } from "./schedule-fields";
import { SpeakerPicker } from "./speaker-picker";

/** Every field of an existing Lecture except its Place, for an Edit Proposal or a correction. */
export function LectureFormFields({
  fields,
  errors,
  today,
  update,
}: {
  fields: LectureFields;
  errors: FieldErrors;
  /** Today's date at the Place. */
  today: string;
  update: (partial: Partial<LectureFields>) => void;
}) {
  return (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="title">Judul</FieldLabel>
        <Input
          id="title"
          value={fields.title}
          aria-invalid={errors.title ? true : undefined}
          onValueChange={(title) => update({ title })}
        />
        <FieldError>{errors.title}</FieldError>
      </Field>
      <ScheduleFields fields={fields} errors={errors} today={today} update={update} />
      <FieldSet>
        <FieldLegend>Pemateri tetap</FieldLegend>
        <SpeakerPicker
          value={fields.speakers}
          onChange={(speakers) => update({ speakers })}
          errors={errors}
        />
      </FieldSet>
      <FieldSet>
        <FieldLegend>Lainnya</FieldLegend>
        <Field>
          <FieldLabel htmlFor="topic">Tema atau kitab</FieldLabel>
          <Input id="topic" value={fields.topic} onValueChange={(topic) => update({ topic })} />
        </Field>
        <Choice
          label="Audiens"
          selected={fields.audience}
          options={AUDIENCE_LABEL}
          onChange={(audience: Audience) => update({ audience })}
        />
        <Field>
          <FieldLabel htmlFor="livestream-url">Link live</FieldLabel>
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
