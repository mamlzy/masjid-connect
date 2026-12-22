import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Button, buttonVariants } from "@workspace/ui/components/button";
import { Card, CardContent } from "@workspace/ui/components/card";
import { CalendarPlus } from "lucide-react";
import { useState } from "react";

import { orpc } from "@/lib/orpc";

import { PlaceForm } from "./place-form";
import { QuotaLine } from "./quota-line";

/** Proposes a new Place, with the map starting at `start`. */
export function ProposePlace({
  start,
  isAdmin,
}: {
  start: { lat?: number; lng?: number; zoom?: number };
  /** An Admin's entry is Verified right away and has no quota. */
  isAdmin: boolean;
}) {
  const queryClient = useQueryClient();
  const [created, setCreated] = useState<{ id: string; name: string } | null>(null);
  const quota = useQuery(orpc.proposal.quota.queryOptions());

  if (created) return <ProposedPlace place={created} isAdmin={isAdmin} />;

  return (
    <PlaceForm
      start={start}
      save={async (input) => {
        const result = await orpc.place.propose.call(input);
        if (result.result === "duplicate") return result.duplicates;
        await Promise.all(
          [orpc.map, orpc.proposal, orpc.admin].map((r) =>
            queryClient.invalidateQueries({ queryKey: r.key() }),
          ),
        );
        setCreated({ id: result.place.id, name: input.name });
        window.scrollTo({ top: 0, behavior: "smooth" });
        return null;
      }}
      renderSubmit={(sending) => (
        <>
          <Button type="submit" size="lg" disabled={sending || quota.data?.remaining === 0}>
            {sending ? "Mengirim…" : isAdmin ? "Simpan Tempat" : "Kirim usulan"}
          </Button>
          <QuotaLine quota={quota.data} />
        </>
      )}
    />
  );
}

/** After submitting: go straight on to proposing a Lecture at this new Place. */
function ProposedPlace({
  place,
  isAdmin,
}: {
  place: { id: string; name: string };
  isAdmin: boolean;
}) {
  return (
    <Card>
      <CardContent className="grid gap-3">
        <div>
          <p className="text-lg font-extrabold tracking-tight">
            {isAdmin ? "Tempat disimpan" : "Tempat diusulkan"}
          </p>
          <p className="text-muted-foreground text-sm">
            {isAdmin
              ? `${place.name} sudah tampil di peta dan langsung Terverifikasi.`
              : `${place.name} sudah tampil di peta sebagai Usulan. Jamaah lain bisa mengonfirmasinya.`}
          </p>
        </div>
        <Link
          to="/tempat/$id/usulkan"
          params={{ id: place.id }}
          className={buttonVariants({ size: "lg" })}
        >
          <CalendarPlus />
          Usulkan kajian di sini
        </Link>
        <Link
          to="/tempat/$id"
          params={{ id: place.id }}
          className={buttonVariants({ variant: "soft" })}
        >
          Lihat Tempat
        </Link>
      </CardContent>
    </Card>
  );
}
