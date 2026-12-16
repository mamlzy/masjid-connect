import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "@tanstack/react-router";
import { Button } from "@workspace/ui/components/button";
import { Textarea } from "@workspace/ui/components/textarea";
import { cn } from "@workspace/ui/lib/utils";
import { Camera, Flag, ImagePlus, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { PhotoHeroPlaceholder } from "@/components/place/hero-photo";
import { signInWithGoogle } from "@/lib/auth-client";
import { orpc } from "@/lib/orpc";
import {
  REPORT_REASONS,
  archiveAttribution,
  compressPhoto,
  type ArchivePhoto,
  type CommunityPhoto,
} from "@/lib/photos";
import type { PlaceDetail } from "@/lib/place";

export const placeGallery = (placeId: string) =>
  orpc.photo.place.queryOptions({ input: { placeId } });

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });

/** Place Detail hero: the first Community Photo, else the first Archive Photo, else a drawing. */
export function PlaceHero({ place }: { place: PlaceDetail }) {
  const { data } = useQuery(placeGallery(place.id));
  const community = data?.community[0];
  const archive = data?.archive[0];
  if (community) {
    return (
      <>
        <img src={community.url} alt={`Foto ${place.name}`} className="size-full object-cover" />
        <span className="absolute right-3.5 bottom-7 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-bold text-white">
          1 / {data.community.length} · Foto Jamaah
        </span>
      </>
    );
  }
  if (archive) {
    return (
      <>
        <img
          src={archive.thumbnail}
          alt={`Foto ${place.name}`}
          className="size-full object-cover"
        />
        <a
          href={archive.page}
          target="_blank"
          rel="noreferrer"
          className="absolute right-3.5 bottom-7 max-w-[70%] truncate rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-bold text-white"
        >
          Foto Arsip · {archiveAttribution(archive)}
        </a>
      </>
    );
  }
  return <PhotoHeroPlaceholder kind={place.kind} />;
}

/** The "Foto" section on Place Detail: Community / Archive Photo tabs, upload, and Reports. */
export function PhotoSection({ place }: { place: PlaceDetail }) {
  const { data } = useQuery(placeGallery(place.id));
  const [tab, setTab] = useState<"community" | "archive">("community");
  const [seen, setSeen] = useState<CommunityPhoto | null>(null);
  const community = data?.community ?? [];
  const archive = data?.archive ?? [];

  const TAB = [
    { id: "community", label: `Foto Jamaah · ${community.length}` },
    { id: "archive", label: `Foto Arsip · ${archive.length}` },
  ] as const;

  return (
    <section className="mt-5">
      <h2 className="text-[15px] font-extrabold tracking-tight">Foto</h2>
      <div role="tablist" aria-label="Sumber foto" className="mt-1.5 mb-2.5 flex gap-4">
        {TAB.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "border-b-2 pb-1 text-[12.5px] font-bold",
              tab === t.id
                ? "border-primary text-foreground"
                : "text-muted-foreground border-transparent",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "community" ? (
        <div role="tabpanel" className="grid gap-2.5">
          {community.length ? (
            <ul className="grid grid-cols-3 gap-1.5">
              {community.map((f) => (
                <li key={f.id}>
                  <button
                    type="button"
                    onClick={() => setSeen(f)}
                    className="block aspect-square w-full overflow-hidden rounded-xl"
                    aria-label={`Lihat foto dari ${f.uploader.displayName}`}
                  >
                    <img src={f.url} alt="" loading="lazy" className="size-full object-cover" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground bg-card rounded-xl border px-3 py-4 text-center text-sm">
              Belum ada Foto Jamaah.
            </p>
          )}
          <PhotoUpload place={place} />
        </div>
      ) : (
        <div role="tabpanel">
          {archive.length ? (
            <ul className="grid grid-cols-2 gap-2.5">
              {archive.map((f) => (
                <ArchiveCard key={f.file} photo={f} />
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground bg-card rounded-xl border px-3 py-4 text-center text-sm">
              Belum ada Foto Arsip dari Wikimedia Commons.
            </p>
          )}
        </div>
      )}

      {seen ? (
        <PhotoViewer
          photo={community.find((f) => f.id === seen.id) ?? seen}
          placeId={place.id}
          onClose={() => setSeen(null)}
        />
      ) : null}
    </section>
  );
}

function ArchiveCard({ photo }: { photo: ArchivePhoto }) {
  return (
    <li className="grid gap-1">
      <a
        href={photo.page}
        target="_blank"
        rel="noreferrer"
        className="block aspect-square overflow-hidden rounded-xl"
      >
        <img
          src={photo.thumbnail}
          alt={photo.file}
          loading="lazy"
          className="size-full object-cover"
        />
      </a>
      <p className="text-muted-foreground text-[11px] leading-snug">
        {photo.author ? `© ${photo.author}` : "Wikimedia Commons"}
        {photo.license ? (
          <>
            {" · "}
            {photo.licenseUrl ? (
              <a href={photo.licenseUrl} target="_blank" rel="noreferrer" className="underline">
                {photo.license}
              </a>
            ) : (
              photo.license
            )}
          </>
        ) : null}
      </p>
    </li>
  );
}

function useRefreshPhotos(placeId: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: placeGallery(placeId).queryKey }),
      queryClient.invalidateQueries({ queryKey: orpc.photo.quota.key() }),
    ]);
}

/** Pick a photo, compress it on the device, optionally pick a Lecture, then upload. */
function PhotoUpload({ place }: { place: PlaceDetail }) {
  const { data: me } = useQuery(orpc.profile.me.queryOptions());
  const { data: quota } = useQuery({ ...orpc.photo.quota.queryOptions(), enabled: !!me });
  const location = useLocation();
  const input = useRef<HTMLInputElement>(null);
  const lectureId = useId();
  const [ready, setReady] = useState<{ file: File; preview: string } | null>(null);
  const [selectedLectureId, setSelectedLectureId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const refresh = useRefreshPhotos(place.id);
  const upload = useMutation(
    orpc.photo.upload.mutationOptions({
      onSuccess: async () => {
        setReady(null);
        await refresh();
      },
    }),
  );

  useEffect(() => () => void (ready && URL.revokeObjectURL(ready.preview)), [ready]);

  const exhausted = quota ? quota.remaining === 0 : false;

  const pickFile = () => {
    if (!me) return void signInWithGoogle(location.href);
    input.current?.click();
  };

  const onPicked = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    upload.reset();
    setCompressing(true);
    try {
      const small = await compressPhoto(file);
      setReady({ file: small, preview: URL.createObjectURL(small) });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCompressing(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className="grid gap-2">
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void onPicked(e.target.files?.[0])}
      />
      {ready ? (
        <div className="bg-card shadow-soft grid gap-2.5 rounded-xl border p-3">
          <img
            src={ready.preview}
            alt="Pratinjau"
            className="max-h-64 w-full rounded-lg object-cover"
          />
          {place.lectures.length ? (
            <label htmlFor={lectureId} className="grid gap-1 text-xs font-semibold">
              Foto dari kajian (opsional)
              <select
                id={lectureId}
                value={selectedLectureId}
                onChange={(e) => setSelectedLectureId(e.target.value)}
                className="bg-card border-border rounded-lg border px-3 py-2 text-sm font-normal"
              >
                <option value="">Bukan dari kajian tertentu</option>
                {place.lectures.map((lecture) => (
                  <option key={lecture.id} value={lecture.id}>
                    {lecture.title}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <p className="text-muted-foreground text-[11px]">
            Sudah dikompres ({Math.round(ready.file.size / 1000)} KB). Data lokasi dari kamera
            dihapus.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" disabled={upload.isPending} onClick={() => setReady(null)}>
              Batal
            </Button>
            <Button
              disabled={upload.isPending}
              onClick={() =>
                upload.mutate({
                  placeId: place.id,
                  lectureId: selectedLectureId || undefined,
                  file: ready.file,
                })
              }
            >
              {upload.isPending ? "Mengunggah…" : "Unggah"}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          variant="soft"
          className="w-full"
          disabled={compressing || exhausted}
          onClick={pickFile}
        >
          {compressing ? <Camera /> : <ImagePlus />}
          {compressing ? "Mengompres foto…" : "Unggah Foto Jamaah"}
        </Button>
      )}
      {quota ? (
        <p className="text-muted-foreground text-center text-[11px]">
          {exhausted
            ? `Batas ${quota.limit} foto per hari tercapai. Coba lagi besok.`
            : `Sisa ${quota.remaining} dari ${quota.limit} foto hari ini`}
        </p>
      ) : null}
      {error || upload.isError ? (
        <p role="alert" className="text-destructive text-xs font-semibold">
          {error ?? upload.error?.message}
        </p>
      ) : null}
    </div>
  );
}

/** Full-size Community Photo, with its caption and a Report button. */
function PhotoViewer({
  photo,
  placeId,
  onClose,
}: {
  photo: CommunityPhoto;
  placeId: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      className="m-auto w-[min(100%-2rem,32rem)] rounded-2xl bg-transparent p-0 backdrop:bg-black/75"
    >
      <div className="bg-card grid overflow-hidden rounded-2xl">
        <div className="relative bg-black">
          <img src={photo.url} alt="" className="max-h-[70dvh] w-full object-contain" />
          <button
            type="button"
            aria-label="Tutup"
            onClick={() => ref.current?.close()}
            className="bg-card text-foreground absolute top-2.5 right-2.5 grid size-9 place-items-center rounded-full"
          >
            <X className="size-5" />
          </button>
        </div>
        <div className="grid gap-2 p-3">
          <p className="text-[13px]">
            <Link
              to="/pengguna/$id"
              params={{ id: photo.uploader.id }}
              className="font-bold hover:underline"
            >
              {photo.uploader.displayName}
            </Link>
            <span className="text-muted-foreground"> · {formatDate(photo.createdAt)}</span>
          </p>
          {photo.lecture ? (
            <p className="text-muted-foreground text-xs">Kajian: {photo.lecture.title}</p>
          ) : null}
          <Report photo={photo} placeId={placeId} />
        </div>
      </div>
    </dialog>
  );
}

function Report({ photo, placeId }: { photo: CommunityPhoto; placeId: string }) {
  const { data: me } = useQuery(orpc.profile.me.queryOptions());
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<(typeof REPORT_REASONS)[number]["value"] | null>(null);
  const [note, setNote] = useState("");
  const refresh = useRefreshPhotos(placeId);
  const report = useMutation(orpc.photo.report.mutationOptions({ onSuccess: () => refresh() }));

  if (me && photo.uploader.id === me.id) return null;
  if (photo.reportedByMe || report.isSuccess) {
    return (
      <p className="text-muted-foreground text-xs">
        Laporanmu sudah dikirim dan akan ditinjau Admin.
      </p>
    );
  }
  if (!open) {
    return (
      <Button
        variant="ghost"
        size="sm"
        className="justify-self-start"
        onClick={() => (me ? setOpen(true) : void signInWithGoogle(location.href))}
      >
        <Flag />
        Laporkan foto
      </Button>
    );
  }
  return (
    <div className="grid gap-2 border-t pt-2">
      <p className="text-xs font-semibold">Kenapa foto ini dilaporkan?</p>
      <div className="grid grid-cols-2 gap-2">
        {REPORT_REASONS.map((option) => (
          <Button
            key={option.value}
            size="sm"
            variant={reason === option.value ? "default" : "outline"}
            aria-pressed={reason === option.value}
            onClick={() => setReason(option.value)}
          >
            {option.label}
          </Button>
        ))}
      </div>
      <Textarea
        value={note}
        maxLength={300}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Catatan untuk Admin (opsional)"
        className="min-h-14 text-sm"
      />
      <Button
        size="sm"
        variant="destructive"
        disabled={!reason || report.isPending}
        onClick={() =>
          reason && report.mutate({ photoId: photo.id, reason, note: note || undefined })
        }
      >
        Kirim Laporan
      </Button>
      {report.isError ? (
        <p role="alert" className="text-destructive text-xs font-semibold">
          {report.error.message}
        </p>
      ) : null}
    </div>
  );
}
