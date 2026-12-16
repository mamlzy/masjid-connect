import { useNavigate } from "@tanstack/react-router";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import { BadgeCheck, CopyCheck } from "lucide-react";

import { useBeriKonfirmasi } from "@/components/konfirmasi/tombol-konfirmasi";
import type { Outputs } from "@/lib/orpc";
import { namaPemateri } from "@/lib/tempat";
import { ringkasPola, ringkasWaktu } from "@/lib/usulan-kajian";

export type KajianMirip = Outputs["kajian"]["cekDuplikat"][number];

/**
 * Isian Pengguna mirip Kajian yang sudah ada: tawarkan Konfirmasi benar atas Kajian
 * itu alih-alih membuat entri baru (GLOSSARY: mengisi data yang sama = Konfirmasi benar). "Bukan, ini kajian lain" mengirim ulang dengan
 * `bukanDuplikat`.
 */
export function KajianMiripPanel({
  tempatId,
  daftar,
  onBukanDuplikat,
  mengirim,
}: {
  tempatId: string;
  daftar: KajianMirip[];
  onBukanDuplikat: () => void;
  mengirim: boolean;
}) {
  const navigate = useNavigate();
  const beri = useBeriKonfirmasi();
  const konfirmasi = (id: string) =>
    beri.mutate(
      { jenis: "lecture", id, nilai: "correct" },
      { onSuccess: () => navigate({ to: "/tempat/$id", params: { id: tempatId } }) },
    );
  return (
    <section
      aria-labelledby="judul-kajian-mirip"
      className="border-primary bg-primary-soft/40 grid gap-3 rounded-xl border p-3.5"
    >
      <div className="flex gap-2">
        <CopyCheck className="text-primary-ink mt-0.5 size-5 shrink-0" />
        <div>
          <h2 id="judul-kajian-mirip" className="font-extrabold">
            Sepertinya kajian ini sudah ada
          </h2>
          <p className="text-muted-foreground text-[13px]">
            Bila sama, beri Konfirmasi saja agar cepat terverifikasi.
          </p>
        </div>
      </div>
      <ul className="grid gap-2">
        {daftar.map((k) => (
          <li key={k.id} className="bg-card grid gap-2 rounded-xl border p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="font-bold">{k.judul}</p>
              {k.status === "verified" ? (
                <Badge variant="terverifikasi">
                  <BadgeCheck />
                  Terverifikasi
                </Badge>
              ) : (
                <Badge variant="usulan">Belum terverifikasi</Badge>
              )}
            </div>
            <p className="text-muted-foreground text-[13px]">
              {ringkasPola(k.pola)} · {ringkasWaktu(k.waktu)}
              {k.pemateri.length ? ` · ${k.pemateri.map(namaPemateri).join(", ")}` : null}
            </p>
            {k.status === "proposed" ? (
              <Button
                type="button"
                size="sm"
                className="justify-self-start"
                disabled={beri.isPending || mengirim}
                onClick={() => konfirmasi(k.id)}
              >
                Ya, ini sama · Konfirmasi
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {beri.isError ? (
        <p role="alert" className="text-destructive text-[13px] font-semibold">
          {beri.error.message}
        </p>
      ) : null}
      <Button type="button" variant="outline" disabled={mengirim} onClick={onBukanDuplikat}>
        Bukan, ini kajian lain
      </Button>
    </section>
  );
}
