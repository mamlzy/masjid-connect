import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "@tanstack/react-router";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { Check, X } from "lucide-react";

import { masukDenganGoogle } from "@/lib/auth-client";
import { orpc, type Inputs, type Outputs } from "@/lib/orpc";

export type RingkasanKonfirmasi = Outputs["konfirmasi"]["lihat"][number];
type JenisTarget = Inputs["konfirmasi"]["beri"]["jenis"];

/** Ringkasan Konfirmasi beberapa Usulan sekaligus, sebagai Map per id. */
export function useRingkasanKonfirmasi(jenis: JenisTarget, ids: string[]) {
  const { data } = useQuery({
    ...orpc.konfirmasi.lihat.queryOptions({ input: { jenis, ids } }),
    enabled: ids.length > 0,
  });
  return new Map((data ?? []).map((r) => [r.id, r]));
}

/**
 * Beri Konfirmasi atas satu Usulan. Saat status berpindah (Terverifikasi/Ditolak),
 * data penemuan ikut disegarkan supaya label dan daftar langsung berubah.
 */
export function useBeriKonfirmasi() {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.konfirmasi.beri.mutationOptions({
      onSuccess: (hasil) =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: orpc.konfirmasi.key() }),
          hasil.status !== "usulan"
            ? Promise.all(
                [
                  orpc.tempat,
                  orpc.peta,
                  orpc.sesi,
                  orpc.kajianku,
                  orpc.cari,
                  orpc.pemateri,
                  orpc.bagikan,
                  orpc.usulanEdit,
                ].map((r) => queryClient.invalidateQueries({ queryKey: r.key() })),
              )
            : null,
        ]),
    }),
  );
}

/** Tombol "Benar" / "Tidak sesuai" di bawah sebuah Usulan, dengan hitungannya. */
export function TombolKonfirmasi({
  jenis,
  ringkasan,
  judul = "Info ini benar?",
  className,
}: {
  jenis: JenisTarget;
  ringkasan: RingkasanKonfirmasi;
  /** Pertanyaan di atas tombol, misal "Libur: info ini benar?". */
  judul?: string;
  className?: string;
}) {
  const { data: saya } = useQuery(orpc.profil.saya.queryOptions());
  const lokasi = useLocation();
  const beri = useBeriKonfirmasi();
  const hitungan = `${ringkasan.benar} benar · ${ringkasan.tidakSesuai} tidak sesuai`;

  if (ringkasan.usulanSaya) {
    return (
      <p className={cn("text-muted-foreground border-t pt-2 text-xs", className)}>
        Usulanmu · menunggu Konfirmasi jamaah ({hitungan})
      </p>
    );
  }

  const pilih = (nilai: "benar" | "tidak_sesuai") => {
    if (!saya) return void masukDenganGoogle(lokasi.href);
    if (ringkasan.saya === nilai) return;
    beri.mutate({ jenis, id: ringkasan.id, nilai });
  };

  return (
    <div className={cn("grid gap-1.5 border-t pt-2", className)}>
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-semibold">{judul}</span>
        <span className="text-muted-foreground">{hitungan}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button
          size="sm"
          variant={ringkasan.saya === "benar" ? "default" : "soft"}
          aria-pressed={ringkasan.saya === "benar"}
          disabled={beri.isPending}
          onClick={() => pilih("benar")}
        >
          <Check />
          Benar
        </Button>
        <Button
          size="sm"
          variant={ringkasan.saya === "tidak_sesuai" ? "destructive" : "outline"}
          aria-pressed={ringkasan.saya === "tidak_sesuai"}
          disabled={beri.isPending}
          onClick={() => pilih("tidak_sesuai")}
        >
          <X />
          Tidak sesuai
        </Button>
      </div>
      {beri.isError ? (
        <p role="alert" className="text-destructive text-xs font-semibold">
          {beri.error.message}
        </p>
      ) : null}
    </div>
  );
}
