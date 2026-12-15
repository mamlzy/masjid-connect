import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import { ArrowRight, Check, ImageOff, X } from "lucide-react";

import { KosongAdmin } from "@/components/admin/kosong";
import { useSegarkanSetelahAksi, waktuLalu, type FotoPemateriMenunggu } from "@/lib/admin";
import { orpc } from "@/lib/orpc";
import { namaLengkap } from "@/lib/pemateri";

/** Foto Pemateri usulan Pengguna: setujui (langsung tampil) atau tolak. */
export function BagianFotoPemateri() {
  const daftar = useQuery(orpc.admin.fotoPemateri.daftar.queryOptions());

  if (daftar.isError) return <p className="text-destructive text-sm">Gagal memuat foto.</p>;
  if (daftar.isPending) return <div className="bg-secondary h-40 animate-pulse rounded-xl" />;
  if (!daftar.data.length) {
    return <KosongAdmin ikon={ImageOff} teks="Tidak ada foto yang menunggu." />;
  }
  return (
    <section className="grid gap-3" aria-label="Foto Pemateri">
      <p className="text-muted-foreground text-sm">
        Pastikan foto benar orangnya dan pantas. Foto yang disetujui menggantikan foto sebelumnya.
      </p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {daftar.data.map((f) => (
          <KartuFoto key={f.id} foto={f} />
        ))}
      </ul>
    </section>
  );
}

function KartuFoto({ foto }: { foto: FotoPemateriMenunggu }) {
  const segarkan = useSegarkanSetelahAksi();
  const putuskan = useMutation(
    orpc.admin.fotoPemateri.putuskan.mutationOptions({ onSuccess: segarkan }),
  );
  const nama = namaLengkap(foto.pemateri);

  return (
    <li className="bg-card shadow-soft grid content-start gap-3 rounded-xl border p-4">
      <div className="flex items-center justify-center gap-3">
        {foto.pemateri.fotoSekarang ? (
          <>
            <img
              src={foto.pemateri.fotoSekarang}
              alt={`Foto ${nama} sekarang`}
              className="size-16 rounded-full object-cover opacity-70"
            />
            <ArrowRight className="text-muted-foreground size-4" />
          </>
        ) : null}
        <a href={foto.url} target="_blank" rel="noreferrer">
          <img
            src={foto.url}
            alt={`Usulan foto ${nama}`}
            className="ring-card shadow-soft size-28 rounded-full object-cover ring-4"
          />
        </a>
      </div>
      <div className="text-center text-sm">
        <Link
          to="/pemateri/$id"
          params={{ id: foto.pemateri.id }}
          className="font-extrabold hover:underline"
        >
          {nama}
        </Link>
        <p className="text-muted-foreground text-xs">
          dari {foto.pengunggah.namaTampilan} · {waktuLalu(foto.dibuatPada)}
          {foto.pengunggah.ditahan ? (
            <Badge variant="destructive" className="ml-1.5">
              Ditahan
            </Badge>
          ) : null}
        </p>
      </div>
      {putuskan.error ? <p className="text-destructive text-sm">{putuskan.error.message}</p> : null}
      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="outline"
          disabled={putuskan.isPending}
          onClick={() => putuskan.mutate({ id: foto.id, keputusan: "tolak" })}
        >
          <X />
          Tolak
        </Button>
        <Button
          disabled={putuskan.isPending}
          onClick={() => putuskan.mutate({ id: foto.id, keputusan: "setujui" })}
        >
          <Check />
          Setujui
        </Button>
      </div>
    </li>
  );
}
