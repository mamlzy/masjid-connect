import { useQuery } from "@tanstack/react-query";
import { cn } from "@workspace/ui/lib/utils";
import { PencilLine } from "lucide-react";

import {
  ConfirmationButtons,
  useConfirmationSummary,
} from "@/components/confirmation/confirm-buttons";
import type { EditProposalSummary } from "@/lib/edit-proposal";
import { orpc } from "@/lib/orpc";

/** Edit Proposals awaiting Confirmation for a Place (and its Lectures) or a single Lecture. */
export function useEditProposal(target: { placeId: string } | { lectureId: string }) {
  const { data } = useQuery(orpc.editProposal.list.queryOptions({ input: target }));
  return data ?? [];
}

/**
 * An "Ada usulan perubahan: …" note next to the old data that still applies, with
 * Confirmation buttons. The new data is applied once the proposal is Verified.
 */
export function EditProposalNote({
  list,
  className,
}: {
  list: EditProposalSummary[];
  className?: string;
}) {
  const confirmation = useConfirmationSummary(
    "edit_proposal",
    list.map((editProposal) => editProposal.id),
  );
  if (!list.length) return null;
  return (
    <div className={cn("grid gap-2", className)}>
      {list.map((editProposal) => {
        const summary = confirmation.get(editProposal.id);
        return (
          <section
            key={editProposal.id}
            aria-label="Usulan perubahan"
            className="border-border bg-muted/60 grid gap-1.5 rounded-xl border border-dashed p-2.5 text-xs"
          >
            <p className="flex items-center gap-1.5 font-bold">
              <PencilLine className="size-3.5 shrink-0" />
              {editProposal.discontinue
                ? "Ada usulan: kajian ini sudah tidak diadakan lagi"
                : "Ada usulan perubahan:"}
            </p>
            {editProposal.details.length ? (
              <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
                {editProposal.details.map((r) => (
                  <div key={r.label} className="contents">
                    <dt className="text-muted-foreground font-semibold">{r.label}</dt>
                    <dd className="min-w-0 break-words">
                      {r.old ? <s className="text-muted-foreground">{r.old}</s> : null}{" "}
                      <b>{r.new ?? "(dikosongkan)"}</b>
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
            <p className="text-muted-foreground">
              Data lama berlaku sampai usulan ini terverifikasi.
            </p>
            {summary ? (
              <ConfirmationButtons
                target={{ kind: "edit_proposal" }}
                summary={summary}
                title="Usulan ini benar?"
              />
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
