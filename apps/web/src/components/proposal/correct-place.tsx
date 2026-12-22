import { useNavigate } from "@tanstack/react-router";
import { Button } from "@workspace/ui/components/button";

import { orpc } from "@/lib/orpc";
import type { PlaceDetail } from "@/lib/place";
import { useRefreshProposals } from "@/lib/refresh";

import { CorrectionNote } from "./correction-note";
import { PlaceForm } from "./place-form";

/** The proposer corrects their own Place while it is still Proposed; it applies right away. */
export function CorrectPlace({ place }: { place: PlaceDetail }) {
  const navigate = useNavigate();
  const refresh = useRefreshProposals();
  return (
    <div className="grid gap-6">
      <CorrectionNote />
      <PlaceForm
        saved={place}
        save={async (input) => {
          const result = await orpc.place.updateProposed.call({ ...input, id: place.id });
          if (result.result === "duplicate") return result.duplicates;
          await refresh();
          await navigate({ to: "/tempat/$id", params: { id: place.id }, replace: true });
          return null;
        }}
        renderSubmit={(sending) => (
          <Button type="submit" size="lg" disabled={sending}>
            {sending ? "Menyimpan…" : "Simpan perbaikan"}
          </Button>
        )}
      />
    </div>
  );
}
