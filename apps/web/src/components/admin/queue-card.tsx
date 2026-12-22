import { useMutation } from "@tanstack/react-query";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { Check, ExternalLink, UserRound, X } from "lucide-react";

import { useRefreshAfterAction, timeAgo, type QueueItem, type QueueKind } from "@/lib/admin";
import { orpc } from "@/lib/orpc";
import { isContentChanged } from "@/lib/refresh";

/**
 * One Proposal in the queue. Reads only the generic `QueueItem` shape, so new Proposal
 * kinds show up here without changes.
 */
export function QueueCard({ kind, item }: { kind: QueueKind; item: QueueItem }) {
  const refresh = useRefreshAfterAction();
  const send = useMutation(
    orpc.admin.queue.decide.mutationOptions({
      onSuccess: refresh,
      onError: async (error) => {
        if (isContentChanged(error)) await refresh();
      },
    }),
  );
  const busy = send.isPending ? send.variables.decision : null;
  const decide = (decision: "approve" | "reject") =>
    send.mutate({ kind, id: item.id, decision, revision: item.revision });

  return (
    <article className="bg-card shadow-soft grid gap-3 rounded-xl border p-4">
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="leading-snug font-extrabold">{item.title}</h3>
          {item.subtitle ? <p className="text-muted-foreground text-sm">{item.subtitle}</p> : null}
        </div>
        {item.confirmation ? <ConfirmationScore {...item.confirmation} /> : null}
      </header>

      {item.details.length ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          {item.details.map((r) => (
            <div key={r.label} className="contents">
              <dt className="text-muted-foreground">{r.label}</dt>
              <dd className="min-w-0 font-semibold break-words">{r.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span className="flex items-center gap-1">
          <UserRound className="size-3.5" />
          {item.proposer ? (
            <>
              <b className="text-foreground">{item.proposer.displayName}</b>
              <span>
                · {item.proposer.verified} terverifikasi
                {item.proposer.rejected ? (
                  <span className="text-destructive"> · {item.proposer.rejected} ditolak</span>
                ) : null}
              </span>
            </>
          ) : (
            "Data impor"
          )}
        </span>
        <span>{timeAgo(item.createdAt)}</span>
        {item.link ? (
          <a
            href={item.link.href}
            target="_blank"
            rel="noreferrer"
            className="text-primary-ink ml-auto flex items-center gap-1 font-bold hover:underline"
          >
            {item.link.label}
            <ExternalLink className="size-3.5" />
          </a>
        ) : null}
      </div>

      {send.isError ? <p className="text-destructive text-sm">{send.error.message}</p> : null}

      <div className="grid grid-cols-2 gap-2">
        <Button variant="destructive" disabled={!!busy} onClick={() => decide("reject")}>
          <X />
          {busy === "reject" ? "Menolak…" : "Tolak"}
        </Button>
        <Button disabled={!!busy} onClick={() => decide("approve")}>
          <Check />
          {busy === "approve" ? "Menyetujui…" : "Setujui"}
        </Button>
      </div>
    </article>
  );
}

function ConfirmationScore({ correct, incorrect }: { correct: number; incorrect: number }) {
  const score = correct - incorrect;
  return (
    <div
      className="bg-secondary grid shrink-0 justify-items-center rounded-lg px-2.5 py-1.5 text-center"
      title={`${correct} benar · ${incorrect} tidak sesuai`}
    >
      <span
        className={cn(
          "text-lg leading-none font-extrabold tabular-nums",
          score > 0 && "text-primary-ink",
          score < 0 && "text-destructive",
        )}
      >
        {score > 0 ? `+${score}` : score}
      </span>
      <span className="text-muted-foreground mt-0.5 text-[11px] font-semibold whitespace-nowrap">
        {correct} ✓ · {incorrect} ✗
      </span>
    </div>
  );
}
