import { useMutation } from "@tanstack/react-query";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { CircleStop } from "lucide-react";
import { useState } from "react";

import { useRefreshAfterAction } from "@/lib/admin";
import { orpc } from "@/lib/orpc";

/**
 * Mark a Lecture Discontinued (Admin only), with a two-step confirmation because the Lecture
 * disappears from the map and lists right away.
 */
export function DiscontinueButton({
  lectureId,
  className,
  afterDiscontinue,
}: {
  lectureId: string;
  className?: string;
  afterDiscontinue?: () => void;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const refresh = useRefreshAfterAction();
  const discontinue = useMutation(
    orpc.admin.lecture.discontinue.mutationOptions({
      onSuccess: async () => {
        afterDiscontinue?.();
        await refresh();
      },
    }),
  );

  if (!confirmed) {
    return (
      <Button variant="outline" size="sm" className={className} onClick={() => setConfirmed(true)}>
        <CircleStop />
        Tetapkan Berhenti
      </Button>
    );
  }
  return (
    <div className={cn("grid gap-2", className)}>
      <p className="text-sm">Kajian akan hilang dari peta dan semua daftar.</p>
      {discontinue.isError ? (
        <p className="text-destructive text-sm">{discontinue.error.message}</p>
      ) : null}
      <div className="flex gap-2">
        <Button variant="ghost" size="sm" onClick={() => setConfirmed(false)}>
          Batal
        </Button>
        <Button
          variant="destructive"
          size="sm"
          disabled={discontinue.isPending}
          onClick={() => discontinue.mutate({ id: lectureId })}
        >
          <CircleStop />
          {discontinue.isPending ? "Menyimpan…" : "Ya, Berhenti"}
        </Button>
      </div>
    </div>
  );
}
