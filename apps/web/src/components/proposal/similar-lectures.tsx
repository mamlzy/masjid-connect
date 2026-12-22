import { useNavigate } from "@tanstack/react-router";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import { BadgeCheck, CopyCheck } from "lucide-react";

import { useGiveConfirmation } from "@/components/confirmation/confirm-buttons";
import { summarizePattern, summarizeTiming } from "@/lib/lecture-proposal";
import type { Outputs } from "@/lib/orpc";
import { speakerName } from "@/lib/place";

export type SimilarLectures = Outputs["lecture"]["checkDuplicates"][number];

/**
 * The User's input resembles an existing Lecture: offer a correct Confirmation on that Lecture
 * instead of creating a new entry (GLOSSARY: entering the same data = a correct Confirmation).
 * "Bukan, ini kajian lain" resubmits with `notDuplicate`.
 */
export function SimilarLecturesPanel({
  placeId,
  list,
  onNotDuplicate,
  sending,
  correcting = false,
}: {
  placeId: string;
  list: SimilarLectures[];
  onNotDuplicate: () => void;
  sending: boolean;
  /** The input corrects an own Proposal, which would then be the duplicate. */
  correcting?: boolean;
}) {
  const navigate = useNavigate();
  const give = useGiveConfirmation();
  const confirmation = (id: string) =>
    give.mutate(
      { kind: "lecture", id, value: "correct" },
      { onSuccess: () => navigate({ to: "/tempat/$id", params: { id: placeId } }) },
    );
  return (
    <section
      aria-labelledby="similar-lectures-title"
      className="border-primary bg-primary-soft/40 grid gap-3 rounded-xl border p-3.5"
    >
      <div className="flex gap-2">
        <CopyCheck className="text-primary-ink mt-0.5 size-5 shrink-0" />
        <div>
          <h2 id="similar-lectures-title" className="font-extrabold">
            Sepertinya kajian ini sudah ada
          </h2>
          <p className="text-muted-foreground text-[13px]">
            {correcting
              ? "Bila sama, beri Konfirmasi di kajian itu lalu tarik usulanmu."
              : "Bila sama, beri Konfirmasi saja agar cepat terverifikasi."}
          </p>
        </div>
      </div>
      <ul className="grid gap-2">
        {list.map((lecture) => (
          <li key={lecture.id} className="bg-card grid gap-2 rounded-xl border p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="font-bold">{lecture.title}</p>
              {lecture.status === "verified" ? (
                <Badge variant="verified">
                  <BadgeCheck />
                  Terverifikasi
                </Badge>
              ) : (
                <Badge variant="proposed">Belum terverifikasi</Badge>
              )}
            </div>
            <p className="text-muted-foreground text-[13px]">
              {summarizePattern(lecture.pattern)} · {summarizeTiming(lecture.timing)}
              {lecture.speakers.length
                ? ` · ${lecture.speakers.map(speakerName).join(", ")}`
                : null}
            </p>
            {lecture.status === "proposed" ? (
              <Button
                type="button"
                size="sm"
                className="justify-self-start"
                disabled={give.isPending || sending}
                onClick={() => confirmation(lecture.id)}
              >
                Ya, ini sama · Konfirmasi
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {give.isError ? (
        <p role="alert" className="text-destructive text-[13px] font-semibold">
          {give.error.message}
        </p>
      ) : null}
      <Button type="button" variant="outline" disabled={sending} onClick={onNotDuplicate}>
        Bukan, ini kajian lain
      </Button>
    </section>
  );
}
