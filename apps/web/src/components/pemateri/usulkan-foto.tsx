import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "@tanstack/react-router";
import { Button } from "@workspace/ui/components/button";
import { Camera, ImagePlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { masukDenganGoogle } from "@/lib/auth-client";
import { kompresFoto } from "@/lib/foto";
import { orpc } from "@/lib/orpc";

/**
 * Usulkan foto untuk Pemateri: pilih, kompres di perangkat, lalu kirim ke antrean Admin.
 * Foto baru tampil setelah disetujui Admin.
 */
export function UsulkanFotoPemateri({
  pemateriId,
  adaFoto,
}: {
  pemateriId: string;
  adaFoto: boolean;
}) {
  const { data: saya } = useQuery(orpc.profil.saya.queryOptions());
  const lokasi = useLocation();
  const input = useRef<HTMLInputElement>(null);
  const [siap, setSiap] = useState<{ berkas: File; pratinjau: string } | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [mengompres, setMengompres] = useState(false);
  const [terkirim, setTerkirim] = useState(false);
  const kirim = useMutation(
    orpc.foto.usulkanPemateri.mutationOptions({
      onSuccess: () => {
        setSiap(null);
        setTerkirim(true);
      },
    }),
  );

  useEffect(() => () => void (siap && URL.revokeObjectURL(siap.pratinjau)), [siap]);

  const pilih = () => {
    if (!saya) return void masukDenganGoogle(lokasi.href);
    input.current?.click();
  };

  const saatDipilih = async (berkas: File | undefined) => {
    if (!berkas) return;
    setGalat(null);
    setTerkirim(false);
    kirim.reset();
    setMengompres(true);
    try {
      const kecil = await kompresFoto(berkas);
      setSiap({ berkas: kecil, pratinjau: URL.createObjectURL(kecil) });
    } catch (e) {
      setGalat((e as Error).message);
    } finally {
      setMengompres(false);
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
        onChange={(e) => void saatDipilih(e.target.files?.[0])}
      />
      {siap ? (
        <div className="bg-card shadow-soft grid w-full justify-items-center gap-2.5 rounded-xl border p-3">
          <img src={siap.pratinjau} alt="Pratinjau" className="size-28 rounded-full object-cover" />
          <p className="text-muted-foreground text-[11px]">
            Foto tampil setelah disetujui Admin. Pastikan benar orangnya.
          </p>
          <div className="grid w-full grid-cols-2 gap-2">
            <Button variant="outline" disabled={kirim.isPending} onClick={() => setSiap(null)}>
              Batal
            </Button>
            <Button
              disabled={kirim.isPending}
              onClick={() => kirim.mutate({ pemateriId, berkas: siap.berkas })}
            >
              {kirim.isPending ? "Mengirim…" : "Kirim"}
            </Button>
          </div>
        </div>
      ) : terkirim ? (
        <output className="bg-primary-soft text-primary-ink block rounded-lg px-3 py-2 text-xs">
          Terima kasih. Foto tampil setelah disetujui Admin.
        </output>
      ) : (
        <Button variant="ghost" size="sm" disabled={mengompres} onClick={pilih}>
          {mengompres ? <Camera /> : <ImagePlus />}
          {mengompres ? "Mengompres foto…" : adaFoto ? "Usulkan foto lain" : "Usulkan foto"}
        </Button>
      )}
      {galat || kirim.isError ? (
        <p role="alert" className="text-destructive text-xs font-semibold">
          {galat ?? kirim.error?.message}
        </p>
      ) : null}
    </div>
  );
}
