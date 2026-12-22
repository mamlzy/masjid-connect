import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "@tanstack/react-router";
import { Button, buttonVariants } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { Check, PencilLine, X } from "lucide-react";

import { signInWithGoogle } from "@/lib/auth-client";
import { orpc, type Inputs, type Outputs } from "@/lib/orpc";
import { isContentChanged, useRefreshProposals } from "@/lib/refresh";

import { WithdrawProposal } from "./withdraw-proposal";

export type ConfirmationSummary = Outputs["confirmation"]["view"][number];
type TargetKind = Inputs["confirmation"]["give"]["kind"];
/**
 * What the buttons are about. For a Lecture or Place, `revision` must come with the content on
 * screen, so a page that is out of date cannot confirm data the User has not seen.
 */
type ConfirmationTarget =
  | { kind: "lecture" | "place"; revision: number }
  | { kind: "exception" | "edit_proposal" };

/** Confirmation summary for several Proposals at once, as a Map by id. */
export function useConfirmationSummary(kind: TargetKind, ids: string[]) {
  const { data } = useQuery({
    ...orpc.confirmation.view.queryOptions({ input: { kind, ids } }),
    enabled: ids.length > 0,
  });
  return new Map((data ?? []).map((r) => [r.id, r]));
}

/**
 * Give a Confirmation on one Proposal. When the status changes (Verified/Rejected), the
 * discovery data is refreshed too so labels and lists change right away. `onRejected` runs
 * before that refresh, because the refresh can unmount the buttons with the Rejected data.
 * If the proposer corrected the data meanwhile, the new content is loaded before the error shows.
 */
export function useGiveConfirmation({
  onRejected,
  onContentChanged,
}: {
  onRejected?: () => void;
  /** For content that `useRefreshProposals` does not reload. */
  onContentChanged?: () => Promise<void>;
} = {}) {
  const queryClient = useQueryClient();
  const refresh = useRefreshProposals();
  return useMutation(
    orpc.confirmation.give.mutationOptions({
      onSuccess: (result) => {
        if (result.status === "rejected") onRejected?.();
        return result.status === "proposed"
          ? queryClient.invalidateQueries({ queryKey: orpc.confirmation.key() })
          : refresh();
      },
      onError: async (error) => {
        if (isContentChanged(error)) await Promise.all([refresh(), onContentChanged?.()]);
      },
    }),
  );
}

/**
 * "Benar" / "Tidak sesuai" buttons under a Proposal, with their counts. Its own proposer sees
 * that it is waiting, and can withdraw it (or correct it, for a Lecture or Place).
 */
export function ConfirmationButtons({
  target,
  summary,
  title = "Info ini benar?",
  className,
  onRejected,
  onWithdrawn,
}: {
  target: ConfirmationTarget;
  summary: ConfirmationSummary;
  /** Question above the buttons, e.g. "Libur: info ini benar?". */
  title?: string;
  className?: string;
  /** This User's Confirmation made the Proposal Rejected, so it is no longer public. */
  onRejected?: () => void;
  /** The proposer withdrew it; awaited before the data is refreshed. */
  onWithdrawn?: () => void | Promise<void>;
}) {
  const { kind } = target;
  const { data: me } = useQuery(orpc.profile.me.queryOptions());
  const location = useLocation();
  const give = useGiveConfirmation({ onRejected });
  const counts = `${summary.correct} benar · ${summary.incorrect} tidak sesuai`;

  if (summary.myProposal) {
    return (
      <div className={cn("grid gap-2 border-t pt-2", className)}>
        <p className="text-muted-foreground text-xs">
          Usulanmu · menunggu Konfirmasi jamaah ({counts})
        </p>
        <div className="flex flex-wrap gap-2">
          {kind === "lecture" || kind === "place" ? (
            <Link
              to={kind === "lecture" ? "/kajian/$id/edit" : "/tempat/$id/edit"}
              params={{ id: summary.id }}
              className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
            >
              <PencilLine />
              Perbaiki usulan
            </Link>
          ) : null}
          <WithdrawProposal kind={kind} id={summary.id} onWithdrawn={onWithdrawn} />
        </div>
      </div>
    );
  }

  const select = (value: "correct" | "incorrect") => {
    if (!me) return void signInWithGoogle(location.href);
    if (summary.me === value) return;
    give.mutate({ ...target, id: summary.id, value });
  };

  return (
    <div className={cn("grid gap-1.5 border-t pt-2", className)}>
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-semibold">{title}</span>
        <span className="text-muted-foreground">{counts}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button
          size="sm"
          variant={summary.me === "correct" ? "default" : "soft"}
          aria-pressed={summary.me === "correct"}
          disabled={give.isPending}
          onClick={() => select("correct")}
        >
          <Check />
          Benar
        </Button>
        <Button
          size="sm"
          variant={summary.me === "incorrect" ? "destructive" : "outline"}
          aria-pressed={summary.me === "incorrect"}
          disabled={give.isPending}
          onClick={() => select("incorrect")}
        >
          <X />
          Tidak sesuai
        </Button>
      </div>
      {give.isError ? (
        <p role="alert" className="text-destructive text-xs font-semibold">
          {give.error.message}
        </p>
      ) : null}
    </div>
  );
}
