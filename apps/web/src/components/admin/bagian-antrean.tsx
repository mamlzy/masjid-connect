import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { cn } from "@workspace/ui/lib/utils";
import { Inbox } from "lucide-react";

import { QueueCard } from "@/components/admin/kartu-antrean";
import type { QueueKind } from "@/lib/admin";
import { orpc } from "@/lib/orpc";

/** `?jenis=` value in the admin URL per queue kind. URLs stay Indonesian (ADR 0007). */
const QUEUE_PARAM: Record<QueueKind, string> = {
  lecture: "kajian",
  place: "tempat",
  speaker: "pemateri",
  exception: "perubahan",
  edit_proposal: "usulan_edit",
};

const queueKindFromParam = (param: string | undefined) =>
  (Object.keys(QUEUE_PARAM) as QueueKind[]).find((k) => QUEUE_PARAM[k] === param);

/**
 * Antrean verifikasi: satu tab per jenis Usulan, dari `admin.antrean.ringkasan`. Jenis baru
 * dari server langsung muncul sebagai tab tanpa perubahan di sini.
 */
export function QueueSection() {
  const { jenis: param } = useSearch({ from: "/admin" });
  const kind = queueKindFromParam(param);
  const navigate = useNavigate({ from: "/admin" });
  const selectKind = (k: QueueKind) =>
    void navigate({ search: (s) => ({ ...s, jenis: QUEUE_PARAM[k] }), replace: true });
  const summary = useQuery(orpc.admin.queue.summary.queryOptions());
  const active = summary.data?.find((r) => r.kind === kind)?.kind ?? summary.data?.[0]?.kind;
  const list = useQuery({
    ...orpc.admin.queue.list.queryOptions({ input: { kind: active! } }),
    enabled: !!active,
  });
  const label = summary.data?.find((r) => r.kind === active)?.label ?? "";

  return (
    <section className="grid gap-4" aria-label="Antrean verifikasi">
      <div role="tablist" aria-label="Jenis Usulan" className="flex flex-wrap gap-2">
        {summary.data?.map((r) => (
          <button
            key={r.kind}
            type="button"
            role="tab"
            aria-selected={r.kind === active}
            onClick={() => selectKind(r.kind)}
            className={cn(
              "flex h-9 items-center gap-2 rounded-full border px-3.5 text-sm font-bold transition-colors",
              r.kind === active
                ? "bg-foreground text-background border-transparent"
                : "bg-card hover:bg-secondary",
            )}
          >
            {r.label}
            <span
              className={cn(
                "min-w-5 rounded-full px-1.5 text-xs tabular-nums",
                r.kind === active ? "bg-background/20" : "bg-secondary",
              )}
            >
              {r.count}
            </span>
          </button>
        ))}
      </div>

      {summary.isError || list.isError ? (
        <p className="text-destructive text-sm">Gagal memuat antrean.</p>
      ) : list.isPending ? (
        <div className="grid gap-3">
          {[0, 1].map((i) => (
            <div key={i} className="bg-secondary h-44 animate-pulse rounded-xl" />
          ))}
        </div>
      ) : list.data.length ? (
        <div className="grid gap-3">
          {list.data.map((item) => (
            <QueueCard key={item.id} kind={active!} item={item} />
          ))}
        </div>
      ) : (
        <div className="text-muted-foreground grid justify-items-center gap-2 rounded-xl border border-dashed px-4 py-10 text-center">
          <Inbox className="size-8" />
          <p className="font-bold">Tidak ada Usulan {label} yang menunggu.</p>
        </div>
      )}
    </section>
  );
}
