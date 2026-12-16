import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import { ArrowRight, Check, ImageOff, X } from "lucide-react";

import { AdminEmpty } from "@/components/admin/empty";
import { useRefreshAfterAction, timeAgo, type PendingSpeakerPhoto } from "@/lib/admin";
import { orpc } from "@/lib/orpc";
import { fullName } from "@/lib/speaker";

/** Speaker photos proposed by Users: approve (shown right away) or reject. */
export function SpeakerPhotoSection() {
  const list = useQuery(orpc.admin.speakerPhoto.list.queryOptions());

  if (list.isError) return <p className="text-destructive text-sm">Gagal memuat foto.</p>;
  if (list.isPending) return <div className="bg-secondary h-40 animate-pulse rounded-xl" />;
  if (!list.data.length) {
    return <AdminEmpty icon={ImageOff} text="Tidak ada foto yang menunggu." />;
  }
  return (
    <section className="grid gap-3" aria-label="Foto Pemateri">
      <p className="text-muted-foreground text-sm">
        Pastikan foto benar orangnya dan pantas. Foto yang disetujui menggantikan foto sebelumnya.
      </p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {list.data.map((f) => (
          <PhotoCard key={f.id} photo={f} />
        ))}
      </ul>
    </section>
  );
}

function PhotoCard({ photo }: { photo: PendingSpeakerPhoto }) {
  const refresh = useRefreshAfterAction();
  const decide = useMutation(
    orpc.admin.speakerPhoto.decide.mutationOptions({ onSuccess: refresh }),
  );
  const name = fullName(photo.speakers);

  return (
    <li className="bg-card shadow-soft grid content-start gap-3 rounded-xl border p-4">
      <div className="flex items-center justify-center gap-3">
        {photo.speakers.currentPhoto ? (
          <>
            <img
              src={photo.speakers.currentPhoto}
              alt={`Foto ${name} sekarang`}
              className="size-16 rounded-full object-cover opacity-70"
            />
            <ArrowRight className="text-muted-foreground size-4" />
          </>
        ) : null}
        <a href={photo.url} target="_blank" rel="noreferrer">
          <img
            src={photo.url}
            alt={`Usulan foto ${name}`}
            className="ring-card shadow-soft size-28 rounded-full object-cover ring-4"
          />
        </a>
      </div>
      <div className="text-center text-sm">
        <Link
          to="/pemateri/$id"
          params={{ id: photo.speakers.id }}
          className="font-extrabold hover:underline"
        >
          {name}
        </Link>
        <p className="text-muted-foreground text-xs">
          dari {photo.uploader.displayName} · {timeAgo(photo.createdAt)}
          {photo.uploader.onHold ? (
            <Badge variant="destructive" className="ml-1.5">
              Ditahan
            </Badge>
          ) : null}
        </p>
      </div>
      {decide.error ? <p className="text-destructive text-sm">{decide.error.message}</p> : null}
      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="outline"
          disabled={decide.isPending}
          onClick={() => decide.mutate({ id: photo.id, decision: "reject" })}
        >
          <X />
          Tolak
        </Button>
        <Button
          disabled={decide.isPending}
          onClick={() => decide.mutate({ id: photo.id, decision: "approve" })}
        >
          <Check />
          Setujui
        </Button>
      </div>
    </li>
  );
}
