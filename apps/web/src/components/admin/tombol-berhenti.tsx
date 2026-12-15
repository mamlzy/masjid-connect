import { useMutation } from "@tanstack/react-query";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { CircleStop } from "lucide-react";
import { useState } from "react";

import { useSegarkanSetelahAksi } from "@/lib/admin";
import { orpc } from "@/lib/orpc";

/**
 * Tetapkan Kajian Berhenti (khusus Admin), dengan konfirmasi dua langkah karena Kajian
 * langsung hilang dari peta dan daftar.
 */
export function TombolBerhenti({
  kajianId,
  className,
  setelahBerhenti,
}: {
  kajianId: string;
  className?: string;
  setelahBerhenti?: () => void;
}) {
  const [yakin, setYakin] = useState(false);
  const segarkan = useSegarkanSetelahAksi();
  const berhenti = useMutation(
    orpc.admin.kajian.berhenti.mutationOptions({
      onSuccess: async () => {
        setelahBerhenti?.();
        await segarkan();
      },
    }),
  );

  if (!yakin) {
    return (
      <Button variant="outline" size="sm" className={className} onClick={() => setYakin(true)}>
        <CircleStop />
        Tetapkan Berhenti
      </Button>
    );
  }
  return (
    <div className={cn("grid gap-2", className)}>
      <p className="text-sm">Kajian akan hilang dari peta dan semua daftar.</p>
      {berhenti.isError ? (
        <p className="text-destructive text-sm">{berhenti.error.message}</p>
      ) : null}
      <div className="flex gap-2">
        <Button variant="ghost" size="sm" onClick={() => setYakin(false)}>
          Batal
        </Button>
        <Button
          variant="destructive"
          size="sm"
          disabled={berhenti.isPending}
          onClick={() => berhenti.mutate({ id: kajianId })}
        >
          <CircleStop />
          {berhenti.isPending ? "Menyimpan…" : "Ya, Berhenti"}
        </Button>
      </div>
    </div>
  );
}
