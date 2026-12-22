import { useMutation } from "@tanstack/react-query";
import { Button } from "@workspace/ui/components/button";
import { Undo2 } from "lucide-react";
import { useState } from "react";

import { orpc, type Inputs } from "@/lib/orpc";
import { useRefreshProposals } from "@/lib/refresh";

type ProposalKind = Inputs["proposal"]["withdraw"]["kind"];

const CONSEQUENCE: Record<ProposalKind, string> = {
  lecture: "Kajian ini akan hilang dari peta dan semua daftar.",
  place: "Tempat ini akan hilang dari peta dan pencarian.",
  exception: "Perubahan ini akan hilang, dan Sesi kembali ke jadwal biasanya.",
  edit_proposal: "Usulan perubahan ini akan hilang. Data yang sekarang tetap berlaku.",
};

/**
 * "Tarik usulan" for the proposer, with a second step because it cannot be undone.
 * `onWithdrawn` runs (and is awaited) before the data is refreshed, so a page about the
 * withdrawn item itself can navigate away first.
 */
export function WithdrawProposal({
  kind,
  id,
  onWithdrawn,
}: {
  kind: ProposalKind;
  id: string;
  onWithdrawn?: () => void | Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const refresh = useRefreshProposals();
  const withdraw = useMutation(
    orpc.proposal.withdraw.mutationOptions({
      onSuccess: async () => {
        await onWithdrawn?.();
        await refresh();
      },
    }),
  );

  if (!asking) {
    return (
      <Button variant="outline" size="sm" onClick={() => setAsking(true)}>
        <Undo2 />
        Tarik usulan
      </Button>
    );
  }
  return (
    <div className="grid w-full gap-2">
      <p className="text-sm">
        <b>Tarik usulan ini?</b> {CONSEQUENCE[kind]}
      </p>
      {withdraw.isError ? (
        <p role="alert" className="text-destructive text-xs font-semibold">
          {withdraw.error.message}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button
          variant="ghost"
          size="sm"
          disabled={withdraw.isPending}
          onClick={() => {
            withdraw.reset();
            setAsking(false);
          }}
        >
          Batal
        </Button>
        <Button
          variant="destructive"
          size="sm"
          disabled={withdraw.isPending}
          onClick={() => withdraw.mutate({ kind, id })}
        >
          <Undo2 />
          {withdraw.isPending ? "Menarik…" : "Ya, tarik"}
        </Button>
      </div>
    </div>
  );
}
