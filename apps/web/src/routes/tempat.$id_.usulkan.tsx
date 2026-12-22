import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { AUDIENCE_LABEL } from "@workspace/db/label";
import { Button } from "@workspace/ui/components/button";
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
import { ChevronLeft } from "lucide-react";
import { useState } from "react";

import { FillFromPoster, CheckMark } from "@/components/proposal/fill-from-poster";
import { ScheduleFields, Choice } from "@/components/proposal/schedule-fields";
import { SignInFirst } from "@/components/proposal/sign-in-first";
import { SimilarLecturesPanel, type SimilarLectures } from "@/components/proposal/similar-lectures";
import { SpeakerPicker } from "@/components/proposal/speaker-picker";
import {
  INITIAL_FIELDS,
  toDuplicateCheck,
  toInput,
  validateFields,
  type Audience,
  type LectureFields,
  type FieldErrors,
} from "@/lib/lecture-proposal";
import { orpc } from "@/lib/orpc";
import { fillFromPoster, POSTER_COLUMN_FROM_FIELD, type PosterColumn } from "@/lib/poster";

const placeDetail = (id: string) => orpc.place.detail.queryOptions({ input: { id } });
const myOccurrences = orpc.profile.me.queryOptions();

export const Route = createFileRoute("/tempat/$id_/usulkan")({
  loader: async ({ context, params }) => {
    try {
      return await context.queryClient.ensureQueryData(placeDetail(params.id));
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "NOT_FOUND" || code === "BAD_REQUEST") throw notFound();
      throw e;
    }
  },
  head: () => ({ meta: [{ title: "Usulkan kajian · Masjid Connect" }] }),
  component: ProposePage,
});

function ProposePage() {
  const { id } = Route.useParams();
  const { data: place } = useQuery(placeDetail(id));
  const { data: me, isPending } = useQuery(myOccurrences);
  if (!place) return null;

  return (
    <main className="mx-auto max-w-lg px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <header className="mb-4 flex items-center gap-3">
        <Link
          to="/tempat/$id"
          params={{ id }}
          aria-label="Kembali"
          className="bg-card shadow-soft grid size-9 shrink-0 place-items-center rounded-full"
        >
          <ChevronLeft className="size-5" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold tracking-tight">Usulkan kajian</h1>
          <p className="text-muted-foreground truncate text-[13px]">{place.name}</p>
        </div>
      </header>
      {isPending ? (
        <p className="text-muted-foreground">Memuat…</p>
      ) : me ? (
        <ProposalForm placeId={id} today={place.today} isAdmin={me.role === "admin"} />
      ) : (
        <SignInFirst
          message="Masuk dulu untuk mengusulkan kajian."
          returnTo={`/tempat/${id}/usulkan`}
        />
      )}
    </main>
  );
}

function ProposalForm({
  placeId,
  today,
  isAdmin,
}: {
  placeId: string;
  today: string;
  /** An Admin's entry is Verified right away and has no quota. */
  isAdmin: boolean;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [fields, setFields] = useState<LectureFields>(INITIAL_FIELDS);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [similar, setSimilar] = useState<SimilarLectures[] | null>(null);
  // Uncertain poster columns; the marker goes away once the User changes them.
  const [uncertain, setUncertain] = useState<ReadonlySet<PosterColumn>>(new Set());
  const quota = useQuery(orpc.proposal.quota.queryOptions());

  // After the first submit attempt, error messages update as the User corrects them.
  const [alreadyTried, setAlreadyTried] = useState(false);

  const update = (partial: Partial<LectureFields>) => {
    const next = { ...fields, ...partial };
    setFields(next);
    if (alreadyTried) setErrors(validateFields(next, today));
    setSimilar(null);
    const changed = Object.keys(partial).map(
      (field) => POSTER_COLUMN_FROM_FIELD[field as keyof LectureFields],
    );
    if (changed.some((column) => column && uncertain.has(column))) {
      setUncertain(new Set([...uncertain].filter((column) => !changed.includes(column))));
    }
  };

  const posterFill = (result: Parameters<typeof fillFromPoster>[1]) => {
    const read = fillFromPoster(fields, result);
    setFields(read.fields);
    if (alreadyTried) setErrors(validateFields(read.fields, today));
    setSimilar(null);
    setUncertain(new Set(read.uncertain));
    return { filled: read.filled.length, uncertain: read.uncertain.length };
  };

  const send = useMutation(
    orpc.lecture.propose.mutationOptions({
      onSuccess: async (result) => {
        if (result.result === "duplicate") {
          setSimilar(result.duplicates);
          requestAnimationFrame(() =>
            document
              .getElementById("similar-lectures")
              ?.scrollIntoView({ behavior: "smooth", block: "center" }),
          );
          return;
        }
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: orpc.place.key() }),
          queryClient.invalidateQueries({ queryKey: orpc.proposal.key() }),
        ]);
        const { id } = result.lecture;
        const hasPage = await queryClient
          .fetchQuery(orpc.share.lecture.queryOptions({ input: { id } }))
          .then(
            () => true,
            (e: { code?: string }) => e.code !== "NOT_FOUND",
          );
        // `replace`: Back must not reopen the submitted form.
        if (hasPage) {
          await navigate({
            to: "/kajian/$id",
            params: { id },
            state: { justProposed: true },
            replace: true,
          });
        } else {
          // Proposals from an On Hold account are hidden, so the Lecture has no page.
          await navigate({ to: "/tempat/$id", params: { id: placeId }, replace: true });
        }
      },
    }),
  );

  const submit = (notDuplicate: boolean) => {
    const wrong = validateFields(fields, today);
    setAlreadyTried(true);
    setErrors(wrong);
    if (Object.keys(wrong).length) return;
    send.mutate({ ...toInput(placeId, fields), notDuplicate });
  };

  const remaining = quota.data?.remaining;

  return (
    <form
      noValidate
      className="grid gap-6 pb-8"
      onSubmit={(e) => {
        e.preventDefault();
        submit(false);
      }}
    >
      <FillFromPoster today={today} onResult={posterFill} />

      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="title">
            Judul
            <CheckMark visible={uncertain.has("title")} />
          </FieldLabel>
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
          mark={{
            pattern: <CheckMark visible={uncertain.has("pattern")} />,
            timing: <CheckMark visible={uncertain.has("timing")} />,
          }}
        />

        <FieldSet>
          <FieldLegend>
            Pemateri
            <CheckMark visible={uncertain.has("speakers")} />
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
            <FieldLabel htmlFor="topic">
              Tema atau kitab
              <CheckMark visible={uncertain.has("topic")} />
            </FieldLabel>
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
            <FieldLabel htmlFor="livestream-url">
              Link live
              <CheckMark visible={uncertain.has("livestreamUrl")} />
            </FieldLabel>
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

      {similar ? (
        <div id="similar-lectures" className="scroll-mt-4">
          <SimilarLecturesPanel
            input={toDuplicateCheck(placeId, fields)}
            list={similar}
            onListChange={setSimilar}
            sending={send.isPending}
            onNotDuplicate={() => submit(true)}
          />
        </div>
      ) : (
        <div className="grid gap-2">
          {send.error ? (
            <p role="alert" className="text-destructive text-sm font-semibold">
              {send.error.message}
            </p>
          ) : null}
          <Button type="submit" size="lg" disabled={send.isPending || remaining === 0}>
            {send.isPending ? "Mengirim…" : isAdmin ? "Simpan kajian" : "Kirim usulan"}
          </Button>
          {quota.data && quota.data.limit !== null ? (
            <p className="text-muted-foreground text-center text-xs">
              {remaining === 0
                ? `Batas ${quota.data.limit} Usulan per hari tercapai. Coba lagi besok.`
                : `Sisa ${remaining} dari ${quota.data.limit} Usulan hari ini${quota.data.newAccount ? " (akun baru)" : ""}.`}
            </p>
          ) : null}
        </div>
      )}
    </form>
  );
}
