import { Link, useNavigate } from "@tanstack/react-router";
import { PLACE_KIND_LABEL } from "@workspace/db/label";
import { Badge } from "@workspace/ui/components/badge";
import { Button, buttonVariants } from "@workspace/ui/components/button";
import { BadgeCheck, CopyCheck } from "lucide-react";

import { useBeriKonfirmasi } from "@/components/konfirmasi/tombol-konfirmasi";
import type { TempatMirip } from "@/lib/usulan-tempat";

/**
 * Sudah ada Tempat bernama mirip di dekat pin: tawarkan Tempat itu (atau Konfirmasi
 * bila masih Usulan) alih-alih membuat Tempat ganda. "Bukan, ini Tempat lain" mengirim
 * dengan `bukanDuplikat`.
 */
export function TempatMiripPanel({
  daftar,
  onBukanDuplikat,
  mengirim,
}: {
  daftar: TempatMirip[];
  onBukanDuplikat: () => void;
  mengirim: boolean;
}) {
  const navigate = useNavigate();
  const beri = useBeriKonfirmasi();
  const konfirmasi = (id: string) =>
    beri.mutate(
      { jenis: "place", id, nilai: "correct" },
      { onSuccess: () => navigate({ to: "/tempat/$id", params: { id } }) },
    );
  return (
    <section
      aria-labelledby="judul-tempat-mirip"
      className="border-primary bg-primary-soft/40 grid gap-3 rounded-xl border p-3.5"
    >
      <div className="flex gap-2">
        <CopyCheck className="text-primary-ink mt-0.5 size-5 shrink-0" />
        <div>
          <h2 id="judul-tempat-mirip" className="font-extrabold">
            Sepertinya Tempat ini sudah ada
          </h2>
          <p className="text-muted-foreground text-[13px]">
            Bila sama, pakai Tempat itu saja agar tidak ganda.
          </p>
        </div>
      </div>
      <ul className="grid gap-2">
        {daftar.map((t) => (
          <li key={t.id} className="bg-card grid gap-2 rounded-xl border p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="font-bold">{t.nama}</p>
              {t.status === "verified" ? (
                <Badge variant="terverifikasi">
                  <BadgeCheck />
                  Terverifikasi
                </Badge>
              ) : (
                <Badge variant="usulan">Belum terverifikasi</Badge>
              )}
            </div>
            <p className="text-muted-foreground text-[13px]">
              {PLACE_KIND_LABEL[t.jenis]} · {t.jarakMeter} m dari pin
              {t.alamat ? ` · ${t.alamat}` : null}
            </p>
            <div className="flex flex-wrap gap-2">
              {t.status === "proposed" ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={beri.isPending || mengirim}
                  onClick={() => konfirmasi(t.id)}
                >
                  Ya, ini sama · Konfirmasi
                </Button>
              ) : null}
              <Link
                to="/tempat/$id"
                params={{ id: t.id }}
                className={buttonVariants({
                  size: "sm",
                  variant: t.status === "proposed" ? "soft" : "default",
                })}
              >
                Pakai Tempat ini
              </Link>
            </div>
          </li>
        ))}
      </ul>
      {beri.isError ? (
        <p role="alert" className="text-destructive text-[13px] font-semibold">
          {beri.error.message}
        </p>
      ) : null}
      <Button type="button" variant="outline" disabled={mengirim} onClick={onBukanDuplikat}>
        Bukan, ini Tempat lain
      </Button>
    </section>
  );
}
