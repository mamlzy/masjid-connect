import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import { Check, FlagOff, Trash } from "lucide-react";

import { AdminEmpty } from "@/components/admin/empty";
import { useRefreshAfterAction, timeAgo, type PhotoReport } from "@/lib/admin";
import { orpc } from "@/lib/orpc";
import { REPORT_REASONS } from "@/lib/photos";

const REASON_LABELS = Object.fromEntries(
  REPORT_REASONS.map((reason) => [reason.value, reason.label]),
);

/** Reported Community Photos: delete the photo or dismiss the Report. */
export function ReportSection() {
  const list = useQuery(orpc.admin.report.list.queryOptions());

  if (list.isError) return <p className="text-destructive text-sm">Gagal memuat Laporan.</p>;
  if (list.isPending) return <div className="bg-secondary h-40 animate-pulse rounded-xl" />;
  if (!list.data.length) return <AdminEmpty icon={FlagOff} text="Tidak ada Laporan." />;
  return (
    <section className="grid gap-3" aria-label="Laporan foto">
      <p className="text-muted-foreground text-sm">
        Foto yang dihapus langsung hilang dari publik. Akun yang 2 fotonya dihapus menjadi Ditahan.
      </p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {list.data.map((item) => (
          <ReportCard key={item.photo.id} item={item} />
        ))}
      </ul>
    </section>
  );
}

function ReportCard({ item }: { item: PhotoReport }) {
  const refresh = useRefreshAfterAction();
  const remove = useMutation(orpc.admin.report.remove.mutationOptions({ onSuccess: refresh }));
  const dismiss = useMutation(orpc.admin.report.dismiss.mutationOptions({ onSuccess: refresh }));
  const busy = remove.isPending || dismiss.isPending;
  const error = remove.error ?? dismiss.error;
  const { photo } = item;

  return (
    <li className="bg-card shadow-soft grid content-start gap-3 overflow-hidden rounded-xl border">
      <a href={photo.url} target="_blank" rel="noreferrer">
        <img
          src={photo.url}
          alt={`Foto di ${photo.place.name}`}
          className="bg-secondary aspect-[4/3] w-full object-cover"
          loading="lazy"
        />
      </a>
      <div className="grid gap-3 px-4 pb-4">
        <div className="text-sm">
          <Link
            to="/tempat/$id"
            params={{ id: photo.place.id }}
            className="font-extrabold hover:underline"
          >
            {photo.place.name}
          </Link>
          <p className="text-muted-foreground text-xs">
            oleh {photo.uploader.displayName} · {timeAgo(photo.createdAt)}
            {photo.uploader.onHold ? (
              <Badge variant="destructive" className="ml-1.5">
                Ditahan
              </Badge>
            ) : null}
          </p>
        </div>

        <ul className="divide-border grid divide-y rounded-lg border text-sm">
          {item.reports.map((report) => (
            <li key={report.id} className="grid gap-0.5 px-3 py-2">
              <p className="flex items-center gap-2">
                <Badge variant="outline">{REASON_LABELS[report.reason]}</Badge>
                <span className="text-muted-foreground min-w-0 truncate text-xs">
                  {report.reporter.displayName} · {timeAgo(report.createdAt)}
                </span>
              </p>
              {report.note ? <p className="text-[13px]">{report.note}</p> : null}
            </li>
          ))}
        </ul>

        {error ? <p className="text-destructive text-sm">{error.message}</p> : null}

        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => dismiss.mutate({ photoId: photo.id })}
          >
            <Check />
            Abaikan
          </Button>
          <Button
            variant="destructive"
            disabled={busy}
            onClick={() => remove.mutate({ photoId: photo.id })}
          >
            <Trash />
            {remove.isPending ? "Menghapus…" : "Hapus foto"}
          </Button>
        </div>
      </div>
    </li>
  );
}
