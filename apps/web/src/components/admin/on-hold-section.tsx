import { useMutation, useQuery } from "@tanstack/react-query";
import { STATUS_LABEL } from "@workspace/db/label";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import { ShieldCheck, ShieldOff } from "lucide-react";

import { InitialsAvatar } from "@/components/initials-avatar";
import { useRefreshAfterAction, type OnHoldAccount } from "@/lib/admin";
import { orpc } from "@/lib/orpc";

const KIND_LABELS = { lecture: "Kajian", place: "Tempat", speaker: "Pemateri" } as const;

/** On Hold accounts: restore (their contributions show again) or keep on hold. */
export function OnHoldSection() {
  const list = useQuery(orpc.admin.onHold.list.queryOptions());

  if (list.isError) return <p className="text-destructive text-sm">Gagal memuat akun.</p>;
  if (list.isPending) return <div className="bg-secondary h-40 animate-pulse rounded-xl" />;
  if (!list.data.length) {
    return (
      <div className="text-muted-foreground grid justify-items-center gap-2 rounded-xl border border-dashed px-4 py-10 text-center">
        <ShieldCheck className="size-8" />
        <p className="font-bold">Tidak ada akun Ditahan.</p>
      </div>
    );
  }
  return (
    <section className="grid gap-3" aria-label="Akun Ditahan">
      <p className="text-muted-foreground text-sm">
        Akun menjadi Ditahan setelah 3 Usulannya Ditolak atau 2 fotonya dihapus Admin. Selama
        Ditahan, Usulan dan fotonya tidak tampil dan Konfirmasinya tidak dihitung.
      </p>
      {list.data.map((account) => (
        <AccountCard key={account.id} account={account} />
      ))}
    </section>
  );
}

function AccountCard({ account }: { account: OnHoldAccount }) {
  const refresh = useRefreshAfterAction();
  const restore = useMutation(orpc.admin.onHold.restore.mutationOptions({ onSuccess: refresh }));
  const uphold = useMutation(orpc.admin.onHold.uphold.mutationOptions({ onSuccess: refresh }));
  const busy = restore.isPending || uphold.isPending;
  const error = restore.error ?? uphold.error;

  return (
    <article className="bg-card shadow-soft grid gap-3 rounded-xl border p-4">
      <header className="flex items-center gap-3">
        <InitialsAvatar name={account.displayName} className="size-10" />
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-extrabold">{account.displayName}</h3>
          <p className="text-muted-foreground text-xs">
            {account.proposal.rejected} ditolak · {account.proposal.verified} terverifikasi ·{" "}
            {account.proposal.pending} menunggu
            {account.removedPhotos ? ` · ${account.removedPhotos} foto dihapus` : ""}
          </p>
        </div>
        {account.upheld ? (
          <Badge variant="outline">Dipertahankan</Badge>
        ) : (
          <Badge variant="destructive">Perlu ditinjau</Badge>
        )}
      </header>

      {account.recentProposals.length ? (
        <ul className="divide-border grid divide-y rounded-lg border text-sm">
          {account.recentProposals.map((proposal, i) => (
            <li key={i} className="flex items-center gap-2 px-3 py-2">
              <span className="text-muted-foreground w-16 shrink-0 text-xs">
                {KIND_LABELS[proposal.kind]}
              </span>
              <span className="min-w-0 flex-1 truncate font-semibold">{proposal.title}</span>
              <Badge variant={proposal.status === "rejected" ? "destructive" : "outline"}>
                {STATUS_LABEL[proposal.status]}
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}

      {error ? <p className="text-destructive text-sm">{error.message}</p> : null}

      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="outline"
          disabled={busy || account.upheld}
          onClick={() => uphold.mutate({ userId: account.id })}
        >
          <ShieldOff />
          Pertahankan
        </Button>
        <Button disabled={busy} onClick={() => restore.mutate({ userId: account.id })}>
          <ShieldCheck />
          {restore.isPending ? "Memulihkan…" : "Pulihkan"}
        </Button>
      </div>
    </article>
  );
}
