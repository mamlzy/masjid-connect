import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "@tanstack/react-router";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { Check, X } from "lucide-react";

import { signInWithGoogle } from "@/lib/auth-client";
import { orpc, type Inputs, type Outputs } from "@/lib/orpc";

export type ConfirmationSummary = Outputs["confirmation"]["view"][number];
type TargetKind = Inputs["confirmation"]["give"]["kind"];

/** Ringkasan Konfirmasi beberapa Usulan sekaligus, sebagai Map per id. */
export function useConfirmationSummary(kind: TargetKind, ids: string[]) {
  const { data } = useQuery({
    ...orpc.confirmation.view.queryOptions({ input: { kind, ids } }),
    enabled: ids.length > 0,
  });
  return new Map((data ?? []).map((r) => [r.id, r]));
}

/**
 * Beri Konfirmasi atas satu Usulan. Saat status berpindah (Terverifikasi/Ditolak),
 * data penemuan ikut disegarkan supaya label dan daftar langsung berubah.
 */
export function useGiveConfirmation() {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.confirmation.give.mutationOptions({
      onSuccess: (result) =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: orpc.confirmation.key() }),
          result.status !== "proposed"
            ? Promise.all(
                [
                  orpc.place,
                  orpc.map,
                  orpc.occurrence,
                  orpc.myLectures,
                  orpc.search,
                  orpc.speaker,
                  orpc.share,
                  orpc.editProposal,
                ].map((r) => queryClient.invalidateQueries({ queryKey: r.key() })),
              )
            : null,
        ]),
    }),
  );
}

/** Tombol "Benar" / "Tidak sesuai" di bawah sebuah Usulan, dengan hitungannya. */
export function ConfirmationButtons({
  kind,
  summary,
  title = "Info ini benar?",
  className,
}: {
  kind: TargetKind;
  summary: ConfirmationSummary;
  /** Pertanyaan di atas tombol, misal "Libur: info ini benar?". */
  title?: string;
  className?: string;
}) {
  const { data: me } = useQuery(orpc.profile.me.queryOptions());
  const location = useLocation();
  const give = useGiveConfirmation();
  const counts = `${summary.correct} benar · ${summary.incorrect} tidak sesuai`;

  if (summary.myProposal) {
    return (
      <p className={cn("text-muted-foreground border-t pt-2 text-xs", className)}>
        Usulanmu · menunggu Konfirmasi jamaah ({counts})
      </p>
    );
  }

  const select = (value: "correct" | "incorrect") => {
    if (!me) return void signInWithGoogle(location.href);
    if (summary.me === value) return;
    give.mutate({ kind, id: summary.id, value });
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
