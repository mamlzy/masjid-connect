import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "@tanstack/react-router";
import { EXCEPTION_KIND_LABEL } from "@workspace/db/label";
import { Button } from "@workspace/ui/components/button";
import { Field, FieldError, FieldLabel } from "@workspace/ui/components/field";
import { Input } from "@workspace/ui/components/input";
import { ToggleGroup, ToggleGroupItem } from "@workspace/ui/components/toggle-group";
import { cn } from "@workspace/ui/lib/utils";
import { PencilLine } from "lucide-react";
import { useId, useState } from "react";

import {
  ConfirmationButtons,
  useConfirmationSummary,
} from "@/components/confirmation/confirm-buttons";
import { SpeakerPicker } from "@/components/proposal/speaker-picker";
import { signInWithGoogle } from "@/lib/auth-client";
import {
  toExceptionInput,
  occurrenceRecordable,
  validateException,
  type ExceptionFields,
  type ExceptionKind,
} from "@/lib/exception";
import { orpc } from "@/lib/orpc";
import { formatShortDate, type PlaceOccurrence } from "@/lib/place";
import { useNow } from "@/lib/use-now";

/**
 * Exceptions section under OccurrenceCard: Confirmation buttons for Exceptions that are
 * still community reports, and "Ada perubahan?" to record a cancellation, a Speaker change,
 * or a time change.
 */
export function OccurrenceException({
  lectureId,
  occurrence,
  today,
}: {
  lectureId: string;
  occurrence: PlaceOccurrence;
  /** Today's date in the Place's time zone. */
  today: string;
}) {
  const now = useNow();
  const proposals = occurrence.exceptions.filter((exception) => exception.status === "proposed");
  const summary = useConfirmationSummary(
    "exception",
    proposals.map((exception) => exception.id),
  );
  // Before hydration there is no device clock yet: the button shows only after it.
  const canRecord = now !== null && occurrenceRecordable(occurrence, today, now);

  return (
    <>
      {proposals.map((exception) => {
        const r = summary.get(exception.id);
        return r ? (
          <ConfirmationButtons
            key={exception.id}
            target={{ kind: "exception" }}
            summary={r}
            title={`${EXCEPTION_KIND_LABEL[exception.kind]}: info ini benar?`}
            className="mt-1"
          />
        ) : null;
      })}
      {canRecord ? <RecordException lectureId={lectureId} occurrence={occurrence} /> : null}
    </>
  );
}

function RecordException({
  lectureId,
  occurrence,
}: {
  lectureId: string;
  occurrence: PlaceOccurrence;
}) {
  const [open, setOpen] = useState(false);
  const { data: me } = useQuery(orpc.profile.me.queryOptions());
  const location = useLocation();

  if (!open) {
    return (
      <Button
        size="sm"
        variant="ghost"
        className="text-muted-foreground justify-self-start"
        onClick={() => (me ? setOpen(true) : signInWithGoogle(location.href))}
      >
        <PencilLine />
        Ada perubahan?
      </Button>
    );
  }
  return (
    <ExceptionForm
      lectureId={lectureId}
      occurrence={occurrence}
      isAdmin={me?.role === "admin"}
      onClose={() => setOpen(false)}
    />
  );
}

const INITIAL_FIELDS: ExceptionFields = { kind: "cancelled", speakers: [], time: "" };

function ExceptionForm({
  lectureId,
  occurrence,
  isAdmin,
  onClose,
}: {
  lectureId: string;
  occurrence: PlaceOccurrence;
  /** An Admin's Exception is Verified right away. */
  isAdmin: boolean;
  onClose: () => void;
}) {
  const id = useId();
  const queryClient = useQueryClient();
  const allowed = useQuery(orpc.exception.mayRecord.queryOptions());
  const [fields, setFields] = useState<ExceptionFields>(INITIAL_FIELDS);
  const [sent, setSent] = useState(false);
  const [alreadyExists, setAlreadyExists] = useState(false);
  const errors = sent ? validateException(fields) : {};

  const record = useMutation(
    orpc.exception.record.mutationOptions({
      onSuccess: async (result) => {
        if (result.result === "already_exists") {
          setAlreadyExists(true);
          return;
        }
        await Promise.all(
          [
            orpc.place,
            orpc.occurrence,
            orpc.myLectures,
            orpc.speaker,
            orpc.confirmation,
            orpc.proposal,
            orpc.admin,
          ].map((r) => queryClient.invalidateQueries({ queryKey: r.key() })),
        );
        onClose();
      },
    }),
  );

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    setSent(true);
    setAlreadyExists(false);
    if (Object.keys(validateException(fields)).length) return;
    if (fields.kind === "speaker_changed" && !fields.speakers.length) return;
    record.mutate(toExceptionInput(lectureId, occurrence.date, fields));
  };

  return (
    <form
      onSubmit={send}
      aria-labelledby={`${id}-title`}
      className="bg-secondary/60 mt-1 grid gap-3 rounded-lg p-3"
    >
      <div className="grid gap-0.5">
        <h5 id={`${id}-title`} className="text-sm font-extrabold">
          Perubahan {formatShortDate(occurrence.date)}
        </h5>
        <p className="text-muted-foreground text-xs">
          Hanya untuk Sesi ini.{" "}
          {isAdmin
            ? "Langsung Terverifikasi."
            : "Langsung tampil sebagai info jamaah sampai dikonfirmasi."}
        </p>
      </div>

      {allowed.data && !allowed.data.allowed ? (
        <p className="text-muted-foreground text-sm">{allowed.data.reason}</p>
      ) : (
        <>
          <ToggleGroup<ExceptionKind>
            aria-label="Jenis perubahan"
            deselectable={false}
            value={[fields.kind]}
            onValueChange={([v]) => v && setFields({ ...fields, kind: v })}
          >
            {(Object.keys(EXCEPTION_KIND_LABEL) as ExceptionKind[]).map((k) => (
              <ToggleGroupItem key={k} value={k}>
                {EXCEPTION_KIND_LABEL[k]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          {fields.kind === "speaker_changed" ? (
            <div className="grid gap-1.5">
              <span className="text-sm font-semibold">Pemateri pengganti</span>
              <SpeakerPicker
                value={fields.speakers}
                onChange={(speakers) => setFields({ ...fields, speakers })}
                errors={errors}
              />
              {sent && !fields.speakers.length ? (
                <p role="alert" className="text-destructive text-xs font-semibold">
                  Pilih minimal satu Pemateri pengganti
                </p>
              ) : null}
            </div>
          ) : null}

          {fields.kind === "time_changed" ? (
            <Field data-invalid={!!errors.time || undefined}>
              <FieldLabel htmlFor={`${id}-time`}>Jam baru (waktu setempat)</FieldLabel>
              <Input
                id={`${id}-time`}
                type="time"
                value={fields.time}
                aria-invalid={!!errors.time || undefined}
                onChange={(e) => setFields({ ...fields, time: e.target.value })}
                className="w-36"
              />
              {errors.time ? <FieldError>{errors.time}</FieldError> : null}
            </Field>
          ) : null}

          {record.isError || alreadyExists ? (
            <p
              role="alert"
              className={cn("text-xs font-semibold", record.isError && "text-destructive")}
            >
              {record.isError
                ? record.error.message
                : "Perubahan yang sama sudah dicatat. Beri Konfirmasi di kartu ini."}
            </p>
          ) : null}
        </>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>
          Batal
        </Button>
        {allowed.data?.allowed ? (
          <Button type="submit" size="sm" disabled={record.isPending}>
            Simpan
          </Button>
        ) : null}
      </div>
    </form>
  );
}
