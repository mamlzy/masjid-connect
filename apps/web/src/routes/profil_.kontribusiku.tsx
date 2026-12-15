import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { buttonVariants } from "@workspace/ui/components/button";
import { Card, CardContent } from "@workspace/ui/components/card";
import { ChevronLeft, UserRound } from "lucide-react";

import {
  MedaliLencana,
  tanggalDiraih,
  type Kontribusiku,
  type LencanaSaya,
} from "@/components/lencana/lencana";
import { MasukDulu } from "@/components/usulan/masuk-dulu";
import { orpc } from "@/lib/orpc";

export const Route = createFileRoute("/profil_/kontribusiku")({
  head: () => ({ meta: [{ title: "Kontribusiku · Masjid Connect" }] }),
  component: HalamanKontribusiku,
});

function HalamanKontribusiku() {
  const { data: saya, isPending: memuatSesi } = useQuery(orpc.profil.saya.queryOptions());
  const kontribusi = useQuery({ ...orpc.kontribusi.saya.queryOptions(), enabled: !!saya });

  return (
    <main className="mx-auto max-w-lg px-4 pt-6 pb-6">
      <div className="flex items-center gap-3">
        <Link
          to="/profil"
          aria-label="Kembali ke Profil"
          className="bg-card shadow-soft grid size-9 place-items-center rounded-full"
        >
          <ChevronLeft className="size-5" />
        </Link>
        <h1 className="text-2xl font-extrabold tracking-tight">Kontribusiku</h1>
      </div>
      <div className="mt-5 grid gap-4">
        {memuatSesi || (saya && kontribusi.isPending) ? (
          <p className="text-muted-foreground">Memuat…</p>
        ) : !saya ? (
          <MasukDulu pesan="Masuk untuk melihat kontribusimu." kembaliKe="/profil/kontribusiku" />
        ) : kontribusi.data ? (
          <>
            <Jumlah jumlah={kontribusi.data.jumlah} />
            <DaftarLencana lencana={kontribusi.data.lencana} />
            <Link
              to="/pengguna/$id"
              params={{ id: saya.id }}
              className={buttonVariants({ variant: "soft" })}
            >
              <UserRound />
              Lihat profil publik
            </Link>
          </>
        ) : (
          <p className="text-destructive text-sm">Gagal memuat kontribusi.</p>
        )}
      </div>
    </main>
  );
}

const BARIS_JUMLAH = [
  ["kajian", "Kajian"],
  ["tempat", "Tempat baru"],
  ["perubahan", "Perubahan"],
  ["usulanEdit", "Usulan Edit"],
  ["konfirmasi", "Konfirmasi sejalan"],
  ["foto", "Foto Jamaah"],
] as const satisfies [keyof Kontribusiku["jumlah"], string][];

function Jumlah({ jumlah }: { jumlah: Kontribusiku["jumlah"] }) {
  return (
    <Card>
      <CardContent className="grid gap-3">
        <h2 className="text-[15px] font-extrabold tracking-tight">Terverifikasi</h2>
        <dl className="grid grid-cols-3 gap-2">
          {BARIS_JUMLAH.map(([kunci, label]) => (
            <div key={kunci} className="bg-muted/60 grid rounded-lg px-2.5 py-2">
              <dd className="text-xl font-extrabold tabular-nums">{jumlah[kunci]}</dd>
              <dt className="text-muted-foreground text-[11px] leading-tight font-semibold">
                {label}
              </dt>
            </div>
          ))}
        </dl>
        <p className="text-muted-foreground text-xs">
          Usulan yang belum terverifikasi atau Ditolak tidak dihitung.
        </p>
      </CardContent>
    </Card>
  );
}

function DaftarLencana({ lencana }: { lencana: LencanaSaya[] }) {
  return (
    <Card>
      <CardContent className="grid gap-4">
        <h2 className="text-[15px] font-extrabold tracking-tight">Lencana</h2>
        <ul className="grid gap-4">
          {lencana.map((l) => (
            <li key={l.jenis} className="flex items-center gap-3">
              <MedaliLencana jenis={l.jenis} diraih={l.diraih} />
              <div className="grid min-w-0 flex-1 gap-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className={l.diraih ? "font-extrabold" : "text-muted-foreground font-bold"}>
                    {l.nama}
                  </p>
                  <span className="text-muted-foreground shrink-0 text-xs font-semibold tabular-nums">
                    {l.diraih && l.diraihPada
                      ? tanggalDiraih(l.diraihPada)
                      : `${Math.min(l.progres, l.ambang)}/${l.ambang}`}
                  </span>
                </div>
                <p className="text-muted-foreground text-xs">{l.syarat}</p>
                {l.diraih ? null : (
                  <progress
                    aria-label={`Progres ${l.nama}`}
                    max={l.ambang}
                    value={Math.min(l.progres, l.ambang)}
                    className="bg-muted [&::-moz-progress-bar]:bg-gold [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-gold h-1.5 w-full appearance-none overflow-hidden rounded-full [&::-moz-progress-bar]:rounded-full [&::-webkit-progress-value]:rounded-full"
                  />
                )}
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
