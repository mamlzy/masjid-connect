import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@workspace/ui/components/button";
import { Field, FieldDescription, FieldLabel } from "@workspace/ui/components/field";
import { Input } from "@workspace/ui/components/input";
import { useState } from "react";

import { useRefreshAfterAction } from "@/lib/admin";
import { orpc, type Outputs } from "@/lib/orpc";

type Thresholds = Outputs["settings"]["thresholds"];

/** Verification thresholds (ADR 0005). Proposals meeting a new threshold change status at once. */
export function SettingsSection() {
  const threshold = useQuery(orpc.settings.thresholds.queryOptions());
  if (threshold.isError)
    return <p className="text-destructive text-sm">Gagal memuat pengaturan.</p>;
  if (threshold.isPending) return <div className="bg-secondary h-56 animate-pulse rounded-xl" />;
  return <ThresholdForm start={threshold.data} />;
}

function ThresholdForm({ start }: { start: Thresholds }) {
  const [confirmation, setConfirmation] = useState(String(start.confirmationThreshold));
  const [score, setScore] = useState(String(start.scoreThreshold));
  const refresh = useRefreshAfterAction();
  const update = useMutation(
    orpc.settings.updateThresholds.mutationOptions({ onSuccess: refresh }),
  );
  const value = { confirmationThreshold: Number(confirmation), scoreThreshold: Number(score) };
  const changed =
    value.confirmationThreshold !== start.confirmationThreshold ||
    value.scoreThreshold !== start.scoreThreshold;

  return (
    <form
      className="bg-card shadow-soft grid gap-5 rounded-xl border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        update.mutate(value);
      }}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="confirmation-threshold">Konfirmasi benar minimal</FieldLabel>
          <Input
            id="confirmation-threshold"
            type="number"
            inputMode="numeric"
            min={1}
            max={50}
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
          />
          <FieldDescription>Dari akun berbeda, untuk menjadi Terverifikasi.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="score-threshold">Ambang skor bersih</FieldLabel>
          <Input
            id="score-threshold"
            type="number"
            inputMode="numeric"
            min={1}
            max={50}
            value={score}
            onChange={(e) => setScore(e.target.value)}
          />
          <FieldDescription>
            Terverifikasi pada skor ≥ +{score || "?"}, Ditolak pada skor ≤ −{score || "?"}.
          </FieldDescription>
        </Field>
      </div>
      {update.isError ? <p className="text-destructive text-sm">{update.error.message}</p> : null}
      {update.isSuccess && !changed ? (
        <p className="text-primary-ink text-sm font-semibold">
          Tersimpan. Usulan yang memenuhi ambang baru sudah berpindah status.
        </p>
      ) : null}
      <Button type="submit" className="justify-self-end" disabled={!changed || update.isPending}>
        {update.isPending ? "Menyimpan…" : "Simpan ambang"}
      </Button>
    </form>
  );
}
