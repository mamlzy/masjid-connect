import { useQuery } from "@tanstack/react-query";
import { cn } from "@workspace/ui/lib/utils";
import { PencilLine } from "lucide-react";

import {
  ConfirmationButtons,
  useConfirmationSummary,
} from "@/components/confirmation/confirm-buttons";
import type { EditProposalSummary } from "@/lib/edit-proposal";
import { orpc } from "@/lib/orpc";

/** Usulan Edit yang menunggu Konfirmasi untuk sebuah Tempat (dan Kajian-nya) atau satu Kajian. */
export function useEditProposal(target: { placeId: string } | { lectureId: string }) {
  const { data } = useQuery(orpc.editProposal.list.queryOptions({ input: target }));
  return data ?? [];
}

/**
 * Catatan "Ada usulan perubahan: …" di samping data lama yang masih berlaku, dengan
 * tombol Konfirmasi. Data baru diterapkan setelah usulan ini Terverifikasi.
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
    list.map((u) => u.id),
  );
  if (!list.length) return null;
  return (
    <div className={cn("grid gap-2", className)}>
      {list.map((u) => {
        const summary = confirmation.get(u.id);
        return (
          <section
            key={u.id}
            aria-label="Usulan perubahan"
            className="border-border bg-muted/60 grid gap-1.5 rounded-xl border border-dashed p-2.5 text-xs"
          >
            <p className="flex items-center gap-1.5 font-bold">
              <PencilLine className="size-3.5 shrink-0" />
              {u.discontinue
                ? "Ada usulan: kajian ini sudah tidak diadakan lagi"
                : "Ada usulan perubahan:"}
            </p>
            {u.details.length ? (
              <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
                {u.details.map((r) => (
                  <div key={r.label} className="contents">
                    <dt className="text-muted-foreground font-semibold">{r.label}</dt>
                    <dd>
                      {r.old ? <s className="text-muted-foreground mr-1">{r.old}</s> : null}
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
                kind="edit_proposal"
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
