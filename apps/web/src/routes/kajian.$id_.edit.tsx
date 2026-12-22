import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { Button } from "@workspace/ui/components/button";
import { Card, CardContent } from "@workspace/ui/components/card";
import { ChevronLeft } from "lucide-react";
import { useState, type ReactNode } from "react";

import { useConfirmationSummary } from "@/components/confirmation/confirm-buttons";
import { CorrectLecture } from "@/components/proposal/correct-lecture";
import { LectureFormFields } from "@/components/proposal/lecture-form-fields";
import { NotYourProposal } from "@/components/proposal/not-your-proposal";
import { Choice } from "@/components/proposal/schedule-fields";
import { SignInFirst } from "@/components/proposal/sign-in-first";
import { useRefreshAfterAction } from "@/lib/admin";
import { fieldsFromLecture, toEditInput } from "@/lib/edit-proposal";
import { validateFields, type LectureFields, type FieldErrors } from "@/lib/lecture-proposal";
import { orpc, type Outputs } from "@/lib/orpc";

type LecturePage = Outputs["share"]["lecture"];

const lectureQuery = (id: string) => orpc.share.lecture.queryOptions({ input: { id } });

/**
 * Edit Proposal for a Verified Lecture: a permanent change, or "no longer held". While the
 * Lecture is still Proposed, its proposer corrects it here directly.
 */
export const Route = createFileRoute("/kajian/$id_/edit")({
  loader: async ({ context, params }) => {
    try {
      const { lecture } = await context.queryClient.ensureQueryData(lectureQuery(params.id));
      if (lecture.status === "verified") return { correcting: false };
      const [summary] = await context.queryClient.ensureQueryData(
        orpc.confirmation.view.queryOptions({ input: { kind: "lecture", ids: [params.id] } }),
      );
      return { correcting: summary?.myProposal ?? false };
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "NOT_FOUND" || code === "BAD_REQUEST") throw notFound();
      throw e;
    }
  },
  head: ({ loaderData }) => ({
    meta: [
      {
        title: `${loaderData?.correcting ? "Perbaiki usulan" : "Usulkan perubahan"} · Masjid Connect`,
      },
    ],
  }),
  component: EditPage,
});

function EditPage() {
  const { id } = Route.useParams();
  const { data } = useQuery(lectureQuery(id));
  const { data: me, isPending } = useQuery(orpc.profile.me.queryOptions());
  const proposal = useConfirmationSummary("lecture", [id]).get(id);
  if (!data) return null;
  const correcting = data.lecture.status === "proposed" && proposal?.myProposal === true;

  let content: ReactNode;
  if (isPending) content = <p className="text-muted-foreground">Memuat…</p>;
  else if (!me)
    content = (
      <SignInFirst
        message="Masuk dulu untuk mengusulkan perubahan."
        returnTo={`/kajian/${id}/edit`}
      />
    );
  else if (correcting) content = <CorrectLecture data={data} />;
  else if (data.lecture.status !== "verified") {
    content = <NotYourProposal kind="lecture" id={id} />;
  } else content = <FormEdit data={data} isAdmin={me.role === "admin"} />;

  return (
    <main className="mx-auto max-w-lg px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <header className="mb-4 flex items-center gap-3">
        <Link
          to="/kajian/$id"
          params={{ id }}
          aria-label="Kembali"
          className="bg-card shadow-soft grid size-9 shrink-0 place-items-center rounded-full"
        >
          <ChevronLeft className="size-5" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold tracking-tight">
            {correcting ? "Perbaiki usulan" : "Usulkan perubahan"}
          </h1>
          <p className="text-muted-foreground truncate text-[13px]">
            {data.lecture.title} · {data.place.name}
          </p>
        </div>
      </header>
      {content}
    </main>
  );
}

function FormEdit({
  data,
  isAdmin,
}: {
  data: LecturePage;
  /** An Admin's change is applied right away and has no quota. */
  isAdmin: boolean;
}) {
  const { lecture, place, today } = data;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"edit" | "discontinue">("edit");
  const [fields, setFields] = useState<LectureFields>(() => fieldsFromLecture(lecture));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [alreadyTried, setAlreadyTried] = useState(false);
  const [alreadyExists, setAlreadyExists] = useState(false);
  const refreshApplied = useRefreshAfterAction();
  const quota = useQuery(orpc.proposal.quota.queryOptions());

  const update = (partial: Partial<LectureFields>) => {
    const next = { ...fields, ...partial };
    setFields(next);
    if (alreadyTried) setErrors(validateFields(next, today));
  };

  const send = useMutation(
    orpc.editProposal.proposeLecture.mutationOptions({
      onSuccess: async (result, input) => {
        await Promise.all(
          [orpc.editProposal, orpc.proposal, orpc.confirmation].map((r) =>
            queryClient.invalidateQueries({ queryKey: r.key() }),
          ),
        );
        if (result.result === "already_exists") return setAlreadyExists(true);
        if (isAdmin && input.discontinue) {
          // A Discontinued Lecture has no page anymore, so leave before refreshing.
          await navigate({ to: "/tempat/$id", params: { id: place.id } });
          return void refreshApplied();
        }
        if (isAdmin) await refreshApplied();
        await navigate({ to: "/kajian/$id", params: { id: lecture.id } });
      },
    }),
  );

  const submit = () => {
    if (mode === "discontinue") return send.mutate({ lectureId: lecture.id, discontinue: true });
    const wrong = validateFields(fields, today);
    setAlreadyTried(true);
    setErrors(wrong);
    if (Object.keys(wrong).length) return;
    send.mutate(toEditInput(lecture.id, fields));
  };

  const remaining = quota.data?.remaining;

  return (
    <form
      noValidate
      className="grid gap-6 pb-8"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <p className="text-muted-foreground text-sm">
        Untuk perubahan permanen. Libur atau ganti Pemateri satu kali dicatat lewat “Ada perubahan?”
        di kartu Sesi.{" "}
        {isAdmin
          ? "Perubahanmu langsung berlaku."
          : "Data lama tetap tampil sampai usulanmu dikonfirmasi jamaah."}
      </p>
      <Choice
        label="Jenis usulan"
        selected={mode}
        options={{ edit: "Ubah jadwal atau data", discontinue: "Sudah tidak ada" }}
        onChange={setMode}
      />

      {mode === "discontinue" ? (
        <Card>
          <CardContent className="text-sm">
            {isAdmin
              ? "Kajian ini sudah tidak diadakan lagi. Begitu disimpan, kajian ini hilang dari peta dan semua daftar."
              : "Kajian ini sudah tidak diadakan lagi. Setelah dikonfirmasi jamaah, kajian ini disembunyikan dari peta."}
          </CardContent>
        </Card>
      ) : (
        <LectureFormFields fields={fields} errors={errors} today={today} update={update} />
      )}

      <div className="grid gap-2">
        {alreadyExists ? (
          <output className="text-primary-ink block text-sm font-semibold">
            Usulan yang sama sudah ada. Beri Konfirmasi di halaman Kajian.
          </output>
        ) : null}
        {send.error ? (
          <p role="alert" className="text-destructive text-sm font-semibold">
            {send.error.message}
          </p>
        ) : null}
        <Button
          type="submit"
          size="lg"
          variant={mode === "discontinue" ? "destructive" : "default"}
          disabled={send.isPending || remaining === 0}
        >
          {send.isPending ? "Mengirim…" : isAdmin ? "Simpan perubahan" : "Kirim usulan"}
        </Button>
        {quota.data && quota.data.limit !== null ? (
          <p className="text-muted-foreground text-center text-xs">
            {remaining === 0
              ? `Batas ${quota.data.limit} Usulan per hari tercapai. Coba lagi besok.`
              : `Sisa ${remaining} dari ${quota.data.limit} Usulan hari ini${quota.data.newAccount ? " (akun baru)" : ""}.`}
          </p>
        ) : null}
      </div>
    </form>
  );
}
