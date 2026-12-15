import { useMutation, useQuery } from "@tanstack/react-query";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import { ShieldCheck, ShieldOff } from "lucide-react";

import { AvatarInisial } from "@/components/avatar-inisial";
import { useSegarkanSetelahAksi, type AkunDitahan } from "@/lib/admin";
import { orpc } from "@/lib/orpc";

const LABEL_STATUS = {
  usulan: "Usulan",
  terverifikasi: "Terverifikasi",
  ditolak: "Ditolak",
  berhenti: "Berhenti",
} as const;
const LABEL_JENIS = { kajian: "Kajian", tempat: "Tempat", pemateri: "Pemateri" } as const;

/** Akun Ditahan: pulihkan (isiannya tampil lagi) atau pertahankan. */
export function BagianDitahan() {
  const daftar = useQuery(orpc.admin.ditahan.daftar.queryOptions());

  if (daftar.isError) return <p className="text-destructive text-sm">Gagal memuat akun.</p>;
  if (daftar.isPending) return <div className="bg-secondary h-40 animate-pulse rounded-xl" />;
  if (!daftar.data.length) {
    return (
      <div className="text-muted-foreground grid justify-items-center gap-2 rounded-xl border border-dashed px-4 py-10 text-center">
        <ShieldCheck className="size-8" />
        <p className="font-bold">Tidak ada akun Ditahan.</p>
      </div>
    );
  }
  return (
    <section className="grid gap-3" aria-label="Akun Ditahan">
      <p className="text-muted-foreground text-sm">
        Akun menjadi Ditahan setelah 3 Usulannya Ditolak atau 2 fotonya dihapus Admin. Selama
        Ditahan, Usulan dan fotonya tidak tampil dan Konfirmasinya tidak dihitung.
      </p>
      {daftar.data.map((akun) => (
        <KartuAkun key={akun.id} akun={akun} />
      ))}
    </section>
  );
}

function KartuAkun({ akun }: { akun: AkunDitahan }) {
  const segarkan = useSegarkanSetelahAksi();
  const pulihkan = useMutation(
    orpc.admin.ditahan.pulihkan.mutationOptions({ onSuccess: segarkan }),
  );
  const pertahankan = useMutation(
    orpc.admin.ditahan.pertahankan.mutationOptions({ onSuccess: segarkan }),
  );
  const sedang = pulihkan.isPending || pertahankan.isPending;
  const galat = pulihkan.error ?? pertahankan.error;

  return (
    <article className="bg-card shadow-soft grid gap-3 rounded-xl border p-4">
      <header className="flex items-center gap-3">
        <AvatarInisial nama={akun.namaTampilan} className="size-10" />
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-extrabold">{akun.namaTampilan}</h3>
          <p className="text-muted-foreground text-xs">
            {akun.usulan.ditolak} ditolak · {akun.usulan.terverifikasi} terverifikasi ·{" "}
            {akun.usulan.menunggu} menunggu
            {akun.fotoDihapus ? ` · ${akun.fotoDihapus} foto dihapus` : ""}
          </p>
        </div>
        {akun.dipertahankan ? (
          <Badge variant="outline">Dipertahankan</Badge>
        ) : (
          <Badge variant="destructive">Perlu ditinjau</Badge>
        )}
      </header>

      {akun.usulanTerbaru.length ? (
        <ul className="divide-border grid divide-y rounded-lg border text-sm">
          {akun.usulanTerbaru.map((u, i) => (
            <li key={i} className="flex items-center gap-2 px-3 py-2">
              <span className="text-muted-foreground w-16 shrink-0 text-xs">
                {LABEL_JENIS[u.jenis]}
              </span>
              <span className="min-w-0 flex-1 truncate font-semibold">{u.judul}</span>
              <Badge variant={u.status === "ditolak" ? "destructive" : "outline"}>
                {LABEL_STATUS[u.status]}
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}

      {galat ? <p className="text-destructive text-sm">{galat.message}</p> : null}

      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="outline"
          disabled={sedang || akun.dipertahankan}
          onClick={() => pertahankan.mutate({ penggunaId: akun.id })}
        >
          <ShieldOff />
          Pertahankan
        </Button>
        <Button disabled={sedang} onClick={() => pulihkan.mutate({ penggunaId: akun.id })}>
          <ShieldCheck />
          {pulihkan.isPending ? "Memulihkan…" : "Pulihkan"}
        </Button>
      </div>
    </article>
  );
}
