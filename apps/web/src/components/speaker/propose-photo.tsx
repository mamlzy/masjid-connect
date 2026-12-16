import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "@tanstack/react-router";
import { Button } from "@workspace/ui/components/button";
import { Camera, ImagePlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { signInWithGoogle } from "@/lib/auth-client";
import { orpc } from "@/lib/orpc";
import { compressPhoto } from "@/lib/photos";

/**
 * Propose a photo for a Speaker: pick, compress on the device, then send to the Admin queue.
 * The photo shows only after an Admin approves it.
 */
export function ProposeSpeakerPhoto({
  speakerId,
  hasPhoto,
}: {
  speakerId: string;
  hasPhoto: boolean;
}) {
  const { data: me } = useQuery(orpc.profile.me.queryOptions());
  const location = useLocation();
  const input = useRef<HTMLInputElement>(null);
  const [ready, setReady] = useState<{ file: File; preview: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const send = useMutation(
    orpc.photo.proposeSpeaker.mutationOptions({
      onSuccess: () => {
        setReady(null);
        setSubmitted(true);
      },
    }),
  );

  useEffect(() => () => void (ready && URL.revokeObjectURL(ready.preview)), [ready]);

  const select = () => {
    if (!me) return void signInWithGoogle(location.href);
    input.current?.click();
  };

  const onPicked = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setSubmitted(false);
    send.reset();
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
    <div className="mt-3 grid w-full max-w-xs justify-items-center gap-2">
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void onPicked(e.target.files?.[0])}
      />
      {ready ? (
        <div className="bg-card shadow-soft grid w-full justify-items-center gap-2.5 rounded-xl border p-3">
          <img src={ready.preview} alt="Pratinjau" className="size-28 rounded-full object-cover" />
          <p className="text-muted-foreground text-[11px]">
            Foto tampil setelah disetujui Admin. Pastikan benar orangnya.
          </p>
          <div className="grid w-full grid-cols-2 gap-2">
            <Button variant="outline" disabled={send.isPending} onClick={() => setReady(null)}>
              Batal
            </Button>
            <Button
              disabled={send.isPending}
              onClick={() => send.mutate({ speakerId, file: ready.file })}
            >
              {send.isPending ? "Mengirim…" : "Kirim"}
            </Button>
          </div>
        </div>
      ) : submitted ? (
        <output className="bg-primary-soft text-primary-ink block rounded-lg px-3 py-2 text-xs">
          Terima kasih. Foto tampil setelah disetujui Admin.
        </output>
      ) : (
        <Button variant="ghost" size="sm" disabled={compressing} onClick={select}>
          {compressing ? <Camera /> : <ImagePlus />}
          {compressing ? "Mengompres foto…" : hasPhoto ? "Usulkan foto lain" : "Usulkan foto"}
        </Button>
      )}
      {error || send.isError ? (
        <p role="alert" className="text-destructive text-xs font-semibold">
          {error ?? send.error?.message}
        </p>
      ) : null}
    </div>
  );
}
