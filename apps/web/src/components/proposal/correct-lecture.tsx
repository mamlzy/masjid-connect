import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@workspace/ui/components/button";
import { useState } from "react";

import { fieldsFromLecture, toCorrectionInput } from "@/lib/edit-proposal";
import {
  toDuplicateCheck,
  validateFields,
  type FieldErrors,
  type LectureFields,
} from "@/lib/lecture-proposal";
import { orpc, type Outputs } from "@/lib/orpc";
import { useRefreshProposals } from "@/lib/refresh";

import { CorrectionNote } from "./correction-note";
import { LectureFormFields } from "./lecture-form-fields";
import { SimilarLecturesPanel, type SimilarLectures } from "./similar-lectures";

/** The proposer corrects their own Lecture while it is still Proposed; it applies right away. */
export function CorrectLecture({ data }: { data: Outputs["share"]["lecture"] }) {
  const { lecture, place, today } = data;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const refresh = useRefreshProposals();
  const [fields, setFields] = useState<LectureFields>(() => fieldsFromLecture(lecture));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [alreadyTried, setAlreadyTried] = useState(false);
  const [similar, setSimilar] = useState<SimilarLectures[] | null>(null);

  const update = (partial: Partial<LectureFields>) => {
    const next = { ...fields, ...partial };
    setFields(next);
    if (alreadyTried) setErrors(validateFields(next, today));
    setSimilar(null);
  };

  const send = useMutation(
    orpc.lecture.updateProposed.mutationOptions({
      onSuccess: async (result) => {
        if (result.result === "duplicate") return setSimilar(result.duplicates);
        // New Speakers use the daily quota.
        await Promise.all([
          refresh(),
          queryClient.invalidateQueries({ queryKey: orpc.proposal.key() }),
        ]);
        await navigate({ to: "/kajian/$id", params: { id: lecture.id }, replace: true });
      },
    }),
  );

  const submit = (notDuplicate: boolean) => {
    const wrong = validateFields(fields, today);
    setAlreadyTried(true);
    setErrors(wrong);
    if (Object.keys(wrong).length) return;
    send.mutate({ ...toCorrectionInput(lecture.id, fields), notDuplicate });
  };

  return (
    <form
      noValidate
      className="grid gap-6 pb-8"
      onSubmit={(e) => {
        e.preventDefault();
        submit(false);
      }}
    >
      <CorrectionNote />
      <LectureFormFields fields={fields} errors={errors} today={today} update={update} />
      <div className="grid gap-2">
        {send.error ? (
          <p role="alert" className="text-destructive text-sm font-semibold">
            {send.error.message}
          </p>
        ) : null}
        {similar ? (
          <SimilarLecturesPanel
            input={{ ...toDuplicateCheck(place.id, fields), exceptId: lecture.id }}
            list={similar}
            onListChange={setSimilar}
            sending={send.isPending}
            correcting
            onNotDuplicate={() => submit(true)}
          />
        ) : (
          <Button type="submit" size="lg" disabled={send.isPending}>
            {send.isPending ? "Menyimpan…" : "Simpan perbaikan"}
          </Button>
        )}
      </div>
    </form>
  );
}
