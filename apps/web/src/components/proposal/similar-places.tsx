import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { PLACE_KIND_LABEL } from "@workspace/db/label";
import { Badge } from "@workspace/ui/components/badge";
import { Button, buttonVariants } from "@workspace/ui/components/button";
import { BadgeCheck, CopyCheck } from "lucide-react";

import { useGiveConfirmation } from "@/components/confirmation/confirm-buttons";
import { orpc, type Inputs } from "@/lib/orpc";
import type { SimilarPlaces } from "@/lib/place-proposal";

/**
 * A Place with a similar name already exists near the pin: offer that Place (or a
 * Confirmation if it is still Proposed) instead of creating a duplicate Place. "Bukan, ini
 * Tempat lain" submits with `notDuplicate`.
 */
export function SimilarPlacesPanel({
  input,
  list,
  onListChange,
  onNotDuplicate,
  sending,
  correcting = false,
}: {
  /** What the list was found for. */
  input: Inputs["place"]["checkDuplicates"];
  list: SimilarPlaces[];
  /** One of them was corrected after the list was loaded; null if none is similar anymore. */
  onListChange: (list: SimilarPlaces[] | null) => void;
  onNotDuplicate: () => void;
  sending: boolean;
  /** The input corrects an own Proposal, which would then be the duplicate. */
  correcting?: boolean;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const give = useGiveConfirmation({
    onContentChanged: async () => {
      const options = orpc.place.checkDuplicates.queryOptions({ input, staleTime: 0 });
      const latest = await queryClient.fetchQuery(options);
      onListChange(latest.length ? latest : null);
    },
  });
  const confirmation = ({ id, revision }: SimilarPlaces) =>
    give.mutate(
      { kind: "place", id, value: "correct", revision },
      { onSuccess: () => navigate({ to: "/tempat/$id", params: { id } }) },
    );
  return (
    <section
      aria-labelledby="similar-places-title"
      className="border-primary bg-primary-soft/40 grid gap-3 rounded-xl border p-3.5"
    >
      <div className="flex gap-2">
        <CopyCheck className="text-primary-ink mt-0.5 size-5 shrink-0" />
        <div>
          <h2 id="similar-places-title" className="font-extrabold">
            Sepertinya Tempat ini sudah ada
          </h2>
          <p className="text-muted-foreground text-[13px]">
            {correcting
              ? "Bila sama, tarik usulanmu dan pakai Tempat itu saja agar tidak ganda."
              : "Bila sama, pakai Tempat itu saja agar tidak ganda."}
          </p>
        </div>
      </div>
      <ul className="grid gap-2">
        {list.map((place) => (
          <li key={place.id} className="bg-card grid gap-2 rounded-xl border p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="font-bold">{place.name}</p>
              {place.status === "verified" ? (
                <Badge variant="verified">
                  <BadgeCheck />
                  Terverifikasi
                </Badge>
              ) : (
                <Badge variant="proposed">Belum terverifikasi</Badge>
              )}
            </div>
            <p className="text-muted-foreground text-[13px]">
              {PLACE_KIND_LABEL[place.kind]} · {place.distanceMeters} m dari pin
              {place.address ? ` · ${place.address}` : null}
            </p>
            <div className="flex flex-wrap gap-2">
              {place.status === "proposed" ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={give.isPending || sending}
                  onClick={() => confirmation(place)}
                >
                  Ya, ini sama · Konfirmasi
                </Button>
              ) : null}
              <Link
                to="/tempat/$id"
                params={{ id: place.id }}
                className={buttonVariants({
                  size: "sm",
                  variant: place.status === "proposed" ? "soft" : "default",
                })}
              >
                Pakai Tempat ini
              </Link>
            </div>
          </li>
        ))}
      </ul>
      {give.isError ? (
        <p role="alert" className="text-destructive text-[13px] font-semibold">
          {give.error.message}
        </p>
      ) : null}
      <Button type="button" variant="outline" disabled={sending} onClick={onNotDuplicate}>
        Bukan, ini Tempat lain
      </Button>
    </section>
  );
}
