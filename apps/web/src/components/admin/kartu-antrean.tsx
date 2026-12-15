import { useMutation } from "@tanstack/react-query";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { Check, ExternalLink, UserRound, X } from "lucide-react";

import {
  useSegarkanSetelahAksi,
  waktuLalu,
  type ItemAntrean,
  type JenisAntrean,
} from "@/lib/admin";
import { orpc } from "@/lib/orpc";

/**
 * Satu Usulan di antrean. Hanya membaca bentuk generik `ItemAntrean`, jadi jenis Usulan
 * baru tampil di sini tanpa perubahan.
 */
export function KartuAntrean({ jenis, item }: { jenis: JenisAntrean; item: ItemAntrean }) {
  const segarkan = useSegarkanSetelahAksi();
  const putuskan = useMutation(
    orpc.admin.antrean.putuskan.mutationOptions({ onSuccess: segarkan }),
  );
  const sedang = putuskan.isPending ? putuskan.variables.keputusan : null;

  return (
    <article className="bg-card shadow-soft grid gap-3 rounded-xl border p-4">
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="leading-snug font-extrabold">{item.judul}</h3>
          {item.subjudul ? <p className="text-muted-foreground text-sm">{item.subjudul}</p> : null}
        </div>
        {item.konfirmasi ? <SkorKonfirmasi {...item.konfirmasi} /> : null}
      </header>

      {item.rincian.length ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          {item.rincian.map((r) => (
            <div key={r.label} className="contents">
              <dt className="text-muted-foreground">{r.label}</dt>
              <dd className="min-w-0 font-semibold break-words">{r.nilai}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span className="flex items-center gap-1">
          <UserRound className="size-3.5" />
          {item.pengusul ? (
            <>
              <b className="text-foreground">{item.pengusul.namaTampilan}</b>
              <span>
                · {item.pengusul.terverifikasi} terverifikasi
                {item.pengusul.ditolak ? (
                  <span className="text-destructive"> · {item.pengusul.ditolak} ditolak</span>
                ) : null}
              </span>
            </>
          ) : (
            "Data impor"
          )}
        </span>
        <span>{waktuLalu(item.dibuatPada)}</span>
        {item.tautan ? (
          <a
            href={item.tautan.href}
            target="_blank"
            rel="noreferrer"
            className="text-primary-ink ml-auto flex items-center gap-1 font-bold hover:underline"
          >
            {item.tautan.label}
            <ExternalLink className="size-3.5" />
          </a>
        ) : null}
      </div>

      {putuskan.isError ? (
        <p className="text-destructive text-sm">{putuskan.error.message}</p>
      ) : null}

      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="destructive"
          disabled={!!sedang}
          onClick={() => putuskan.mutate({ jenis, id: item.id, keputusan: "tolak" })}
        >
          <X />
          {sedang === "tolak" ? "Menolak…" : "Tolak"}
        </Button>
        <Button
          disabled={!!sedang}
          onClick={() => putuskan.mutate({ jenis, id: item.id, keputusan: "setujui" })}
        >
          <Check />
          {sedang === "setujui" ? "Menyetujui…" : "Setujui"}
        </Button>
      </div>
    </article>
  );
}

function SkorKonfirmasi({ benar, tidakSesuai }: { benar: number; tidakSesuai: number }) {
  const skor = benar - tidakSesuai;
  return (
    <div
      className="bg-secondary grid shrink-0 justify-items-center rounded-lg px-2.5 py-1.5 text-center"
      title={`${benar} benar · ${tidakSesuai} tidak sesuai`}
    >
      <span
        className={cn(
          "text-lg leading-none font-extrabold tabular-nums",
          skor > 0 && "text-primary-ink",
          skor < 0 && "text-destructive",
        )}
      >
        {skor > 0 ? `+${skor}` : skor}
      </span>
      <span className="text-muted-foreground mt-0.5 text-[11px] font-semibold whitespace-nowrap">
        {benar} ✓ · {tidakSesuai} ✗
      </span>
    </div>
  );
}
