import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "@tanstack/react-router";
import { Button } from "@workspace/ui/components/button";
import { Textarea } from "@workspace/ui/components/textarea";
import { cn } from "@workspace/ui/lib/utils";
import { Camera, Flag, ImagePlus, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { FotoHeroPlaceholder } from "@/components/tempat/foto-hero";
import { masukDenganGoogle } from "@/lib/auth-client";
import {
  ALASAN_LAPORAN,
  atribusiArsip,
  kompresFoto,
  type FotoArsip,
  type FotoJamaah,
} from "@/lib/foto";
import { orpc } from "@/lib/orpc";
import type { DetailTempat } from "@/lib/tempat";

export const galeriTempat = (tempatId: string) =>
  orpc.foto.tempat.queryOptions({ input: { tempatId } });

const formatTanggal = (iso: string) =>
  new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });

/** Hero Detail Tempat: Foto Jamaah pertama, lalu Foto Arsip pertama, lalu ilustrasi. */
export function HeroTempat({ tempat }: { tempat: DetailTempat }) {
  const { data } = useQuery(galeriTempat(tempat.id));
  const jamaah = data?.jamaah[0];
  const arsip = data?.arsip[0];
  if (jamaah) {
    return (
      <>
        <img src={jamaah.url} alt={`Foto ${tempat.nama}`} className="size-full object-cover" />
        <span className="absolute right-3.5 bottom-7 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-bold text-white">
          1 / {data.jamaah.length} · Foto Jamaah
        </span>
      </>
    );
  }
  if (arsip) {
    return (
      <>
        <img src={arsip.thumbnail} alt={`Foto ${tempat.nama}`} className="size-full object-cover" />
        <a
          href={arsip.halaman}
          target="_blank"
          rel="noreferrer"
          className="absolute right-3.5 bottom-7 max-w-[70%] truncate rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-bold text-white"
        >
          Foto Arsip · {atribusiArsip(arsip)}
        </a>
      </>
    );
  }
  return <FotoHeroPlaceholder jenis={tempat.jenis} />;
}

/** Bagian "Foto" di Detail Tempat: tab Foto Jamaah / Foto Arsip, unggah, dan Laporan. */
export function BagianFoto({ tempat }: { tempat: DetailTempat }) {
  const { data } = useQuery(galeriTempat(tempat.id));
  const [tab, setTab] = useState<"jamaah" | "arsip">("jamaah");
  const [dilihat, setDilihat] = useState<FotoJamaah | null>(null);
  const jamaah = data?.jamaah ?? [];
  const arsip = data?.arsip ?? [];

  const TAB = [
    { id: "jamaah", label: `Foto Jamaah · ${jamaah.length}` },
    { id: "arsip", label: `Foto Arsip · ${arsip.length}` },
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

      {tab === "jamaah" ? (
        <div role="tabpanel" className="grid gap-2.5">
          {jamaah.length ? (
            <ul className="grid grid-cols-3 gap-1.5">
              {jamaah.map((f) => (
                <li key={f.id}>
                  <button
                    type="button"
                    onClick={() => setDilihat(f)}
                    className="block aspect-square w-full overflow-hidden rounded-xl"
                    aria-label={`Lihat foto dari ${f.pengunggah.namaTampilan}`}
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
          <UnggahFoto tempat={tempat} />
        </div>
      ) : (
        <div role="tabpanel">
          {arsip.length ? (
            <ul className="grid grid-cols-2 gap-2.5">
              {arsip.map((f) => (
                <KartuArsip key={f.berkas} foto={f} />
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground bg-card rounded-xl border px-3 py-4 text-center text-sm">
              Belum ada Foto Arsip dari Wikimedia Commons.
            </p>
          )}
        </div>
      )}

      {dilihat ? (
        <LihatFoto
          foto={jamaah.find((f) => f.id === dilihat.id) ?? dilihat}
          tempatId={tempat.id}
          onTutup={() => setDilihat(null)}
        />
      ) : null}
    </section>
  );
}

function KartuArsip({ foto }: { foto: FotoArsip }) {
  return (
    <li className="grid gap-1">
      <a
        href={foto.halaman}
        target="_blank"
        rel="noreferrer"
        className="block aspect-square overflow-hidden rounded-xl"
      >
        <img
          src={foto.thumbnail}
          alt={foto.berkas}
          loading="lazy"
          className="size-full object-cover"
        />
      </a>
      <p className="text-muted-foreground text-[11px] leading-snug">
        {foto.pembuat ? `© ${foto.pembuat}` : "Wikimedia Commons"}
        {foto.lisensi ? (
          <>
            {" · "}
            {foto.lisensiUrl ? (
              <a href={foto.lisensiUrl} target="_blank" rel="noreferrer" className="underline">
                {foto.lisensi}
              </a>
            ) : (
              foto.lisensi
            )}
          </>
        ) : null}
      </p>
    </li>
  );
}

function useSegarkanFoto(tempatId: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: galeriTempat(tempatId).queryKey }),
      queryClient.invalidateQueries({ queryKey: orpc.foto.jatah.key() }),
    ]);
}

/** Pilih foto, kompres di perangkat, opsional pilih Kajian, lalu unggah. */
function UnggahFoto({ tempat }: { tempat: DetailTempat }) {
  const { data: saya } = useQuery(orpc.profil.saya.queryOptions());
  const { data: jatah } = useQuery({ ...orpc.foto.jatah.queryOptions(), enabled: !!saya });
  const lokasi = useLocation();
  const input = useRef<HTMLInputElement>(null);
  const idKajian = useId();
  const [siap, setSiap] = useState<{ berkas: File; pratinjau: string } | null>(null);
  const [kajianId, setKajianId] = useState("");
  const [galat, setGalat] = useState<string | null>(null);
  const [mengompres, setMengompres] = useState(false);
  const segarkan = useSegarkanFoto(tempat.id);
  const unggah = useMutation(
    orpc.foto.unggah.mutationOptions({
      onSuccess: async () => {
        setSiap(null);
        await segarkan();
      },
    }),
  );

  useEffect(() => () => void (siap && URL.revokeObjectURL(siap.pratinjau)), [siap]);

  const habis = jatah ? jatah.sisa === 0 : false;

  const pilih = () => {
    if (!saya) return void masukDenganGoogle(lokasi.href);
    input.current?.click();
  };

  const saatDipilih = async (berkas: File | undefined) => {
    if (!berkas) return;
    setGalat(null);
    unggah.reset();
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
    <div className="grid gap-2">
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void saatDipilih(e.target.files?.[0])}
      />
      {siap ? (
        <div className="bg-card shadow-soft grid gap-2.5 rounded-xl border p-3">
          <img
            src={siap.pratinjau}
            alt="Pratinjau"
            className="max-h-64 w-full rounded-lg object-cover"
          />
          {tempat.kajian.length ? (
            <label htmlFor={idKajian} className="grid gap-1 text-xs font-semibold">
              Foto dari kajian (opsional)
              <select
                id={idKajian}
                value={kajianId}
                onChange={(e) => setKajianId(e.target.value)}
                className="bg-card border-border rounded-lg border px-3 py-2 text-sm font-normal"
              >
                <option value="">Bukan dari kajian tertentu</option>
                {tempat.kajian.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.judul}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <p className="text-muted-foreground text-[11px]">
            Sudah dikompres ({Math.round(siap.berkas.size / 1000)} KB). Data lokasi dari kamera
            dihapus.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" disabled={unggah.isPending} onClick={() => setSiap(null)}>
              Batal
            </Button>
            <Button
              disabled={unggah.isPending}
              onClick={() =>
                unggah.mutate({
                  tempatId: tempat.id,
                  kajianId: kajianId || undefined,
                  berkas: siap.berkas,
                })
              }
            >
              {unggah.isPending ? "Mengunggah…" : "Unggah"}
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="soft" className="w-full" disabled={mengompres || habis} onClick={pilih}>
          {mengompres ? <Camera /> : <ImagePlus />}
          {mengompres ? "Mengompres foto…" : "Unggah Foto Jamaah"}
        </Button>
      )}
      {jatah ? (
        <p className="text-muted-foreground text-center text-[11px]">
          {habis
            ? `Batas ${jatah.batas} foto per hari tercapai. Coba lagi besok.`
            : `Sisa ${jatah.sisa} dari ${jatah.batas} foto hari ini`}
        </p>
      ) : null}
      {galat || unggah.isError ? (
        <p role="alert" className="text-destructive text-xs font-semibold">
          {galat ?? unggah.error?.message}
        </p>
      ) : null}
    </div>
  );
}

/** Foto Jamaah ukuran penuh, dengan keterangan dan tombol Laporkan. */
function LihatFoto({
  foto,
  tempatId,
  onTutup,
}: {
  foto: FotoJamaah;
  tempatId: string;
  onTutup: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={onTutup}
      className="m-auto w-[min(100%-2rem,32rem)] rounded-2xl bg-transparent p-0 backdrop:bg-black/75"
    >
      <div className="bg-card grid overflow-hidden rounded-2xl">
        <div className="relative bg-black">
          <img src={foto.url} alt="" className="max-h-[70dvh] w-full object-contain" />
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
              params={{ id: foto.pengunggah.id }}
              className="font-bold hover:underline"
            >
              {foto.pengunggah.namaTampilan}
            </Link>
            <span className="text-muted-foreground"> · {formatTanggal(foto.dibuatPada)}</span>
          </p>
          {foto.kajian ? (
            <p className="text-muted-foreground text-xs">Kajian: {foto.kajian.judul}</p>
          ) : null}
          <Laporkan foto={foto} tempatId={tempatId} />
        </div>
      </div>
    </dialog>
  );
}

function Laporkan({ foto, tempatId }: { foto: FotoJamaah; tempatId: string }) {
  const { data: saya } = useQuery(orpc.profil.saya.queryOptions());
  const lokasi = useLocation();
  const [buka, setBuka] = useState(false);
  const [alasan, setAlasan] = useState<(typeof ALASAN_LAPORAN)[number]["nilai"] | null>(null);
  const [catatan, setCatatan] = useState("");
  const segarkan = useSegarkanFoto(tempatId);
  const laporkan = useMutation(orpc.foto.laporkan.mutationOptions({ onSuccess: () => segarkan() }));

  if (saya && foto.pengunggah.id === saya.id) return null;
  if (foto.dilaporkanSaya || laporkan.isSuccess) {
    return (
      <p className="text-muted-foreground text-xs">
        Laporanmu sudah dikirim dan akan ditinjau Admin.
      </p>
    );
  }
  if (!buka) {
    return (
      <Button
        variant="ghost"
        size="sm"
        className="justify-self-start"
        onClick={() => (saya ? setBuka(true) : void masukDenganGoogle(lokasi.href))}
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
        {ALASAN_LAPORAN.map((a) => (
          <Button
            key={a.nilai}
            size="sm"
            variant={alasan === a.nilai ? "default" : "outline"}
            aria-pressed={alasan === a.nilai}
            onClick={() => setAlasan(a.nilai)}
          >
            {a.label}
          </Button>
        ))}
      </div>
      <Textarea
        value={catatan}
        maxLength={300}
        onChange={(e) => setCatatan(e.target.value)}
        placeholder="Catatan untuk Admin (opsional)"
        className="min-h-14 text-sm"
      />
      <Button
        size="sm"
        variant="destructive"
        disabled={!alasan || laporkan.isPending}
        onClick={() =>
          alasan && laporkan.mutate({ fotoId: foto.id, alasan, catatan: catatan || undefined })
        }
      >
        Kirim Laporan
      </Button>
      {laporkan.isError ? (
        <p role="alert" className="text-destructive text-xs font-semibold">
          {laporkan.error.message}
        </p>
      ) : null}
    </div>
  );
}
