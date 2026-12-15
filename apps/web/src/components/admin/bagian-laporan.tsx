import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import { Check, FlagOff, Trash } from "lucide-react";

import { KosongAdmin } from "@/components/admin/kosong";
import { useSegarkanSetelahAksi, waktuLalu, type LaporanFoto } from "@/lib/admin";
import { ALASAN_LAPORAN } from "@/lib/foto";
import { orpc } from "@/lib/orpc";

const LABEL_ALASAN = Object.fromEntries(ALASAN_LAPORAN.map((a) => [a.nilai, a.label]));

/** Foto Jamaah yang dilaporkan: hapus foto atau abaikan Laporannya. */
export function BagianLaporan() {
  const daftar = useQuery(orpc.admin.laporan.daftar.queryOptions());

  if (daftar.isError) return <p className="text-destructive text-sm">Gagal memuat Laporan.</p>;
  if (daftar.isPending) return <div className="bg-secondary h-40 animate-pulse rounded-xl" />;
  if (!daftar.data.length) return <KosongAdmin ikon={FlagOff} teks="Tidak ada Laporan." />;
  return (
    <section className="grid gap-3" aria-label="Laporan foto">
      <p className="text-muted-foreground text-sm">
        Foto yang dihapus langsung hilang dari publik. Akun yang 2 fotonya dihapus menjadi Ditahan.
      </p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {daftar.data.map((item) => (
          <KartuLaporan key={item.foto.id} item={item} />
        ))}
      </ul>
    </section>
  );
}

function KartuLaporan({ item }: { item: LaporanFoto }) {
  const segarkan = useSegarkanSetelahAksi();
  const hapus = useMutation(orpc.admin.laporan.hapus.mutationOptions({ onSuccess: segarkan }));
  const abaikan = useMutation(orpc.admin.laporan.abaikan.mutationOptions({ onSuccess: segarkan }));
  const sedang = hapus.isPending || abaikan.isPending;
  const galat = hapus.error ?? abaikan.error;
  const { foto } = item;

  return (
    <li className="bg-card shadow-soft grid content-start gap-3 overflow-hidden rounded-xl border">
      <a href={foto.url} target="_blank" rel="noreferrer">
        <img
          src={foto.url}
          alt={`Foto di ${foto.tempat.nama}`}
          className="bg-secondary aspect-[4/3] w-full object-cover"
          loading="lazy"
        />
      </a>
      <div className="grid gap-3 px-4 pb-4">
        <div className="text-sm">
          <Link
            to="/tempat/$id"
            params={{ id: foto.tempat.id }}
            className="font-extrabold hover:underline"
          >
            {foto.tempat.nama}
          </Link>
          <p className="text-muted-foreground text-xs">
            oleh {foto.pengunggah.namaTampilan} · {waktuLalu(foto.dibuatPada)}
            {foto.pengunggah.ditahan ? (
              <Badge variant="destructive" className="ml-1.5">
                Ditahan
              </Badge>
            ) : null}
          </p>
        </div>

        <ul className="divide-border grid divide-y rounded-lg border text-sm">
          {item.laporan.map((l) => (
            <li key={l.id} className="grid gap-0.5 px-3 py-2">
              <p className="flex items-center gap-2">
                <Badge variant="outline">{LABEL_ALASAN[l.alasan]}</Badge>
                <span className="text-muted-foreground min-w-0 truncate text-xs">
                  {l.pelapor.namaTampilan} · {waktuLalu(l.dibuatPada)}
                </span>
              </p>
              {l.catatan ? <p className="text-[13px]">{l.catatan}</p> : null}
            </li>
          ))}
        </ul>

        {galat ? <p className="text-destructive text-sm">{galat.message}</p> : null}

        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="outline"
            disabled={sedang}
            onClick={() => abaikan.mutate({ fotoId: foto.id })}
          >
            <Check />
            Abaikan
          </Button>
          <Button
            variant="destructive"
            disabled={sedang}
            onClick={() => hapus.mutate({ fotoId: foto.id })}
          >
            <Trash />
            {hapus.isPending ? "Menghapus…" : "Hapus foto"}
          </Button>
        </div>
      </div>
    </li>
  );
}
