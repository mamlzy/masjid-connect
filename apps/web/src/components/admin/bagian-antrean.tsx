import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { cn } from "@workspace/ui/lib/utils";
import { Inbox } from "lucide-react";

import { KartuAntrean } from "@/components/admin/kartu-antrean";
import type { JenisAntrean } from "@/lib/admin";
import { orpc } from "@/lib/orpc";

/**
 * Antrean verifikasi: satu tab per jenis Usulan, dari `admin.antrean.ringkasan`. Jenis baru
 * dari server langsung muncul sebagai tab tanpa perubahan di sini.
 */
export function BagianAntrean() {
  const { jenis } = useSearch({ from: "/admin" });
  const navigate = useNavigate({ from: "/admin" });
  const pilihJenis = (j: JenisAntrean) =>
    void navigate({ search: (s) => ({ ...s, jenis: j }), replace: true });
  const ringkasan = useQuery(orpc.admin.antrean.ringkasan.queryOptions());
  const aktif = ringkasan.data?.find((r) => r.jenis === jenis)?.jenis ?? ringkasan.data?.[0]?.jenis;
  const daftar = useQuery({
    ...orpc.admin.antrean.daftar.queryOptions({ input: { jenis: aktif! } }),
    enabled: !!aktif,
  });
  const label = ringkasan.data?.find((r) => r.jenis === aktif)?.label ?? "";

  return (
    <section className="grid gap-4" aria-label="Antrean verifikasi">
      <div role="tablist" aria-label="Jenis Usulan" className="flex flex-wrap gap-2">
        {ringkasan.data?.map((r) => (
          <button
            key={r.jenis}
            type="button"
            role="tab"
            aria-selected={r.jenis === aktif}
            onClick={() => pilihJenis(r.jenis)}
            className={cn(
              "flex h-9 items-center gap-2 rounded-full border px-3.5 text-sm font-bold transition-colors",
              r.jenis === aktif
                ? "bg-foreground text-background border-transparent"
                : "bg-card hover:bg-secondary",
            )}
          >
            {r.label}
            <span
              className={cn(
                "min-w-5 rounded-full px-1.5 text-xs tabular-nums",
                r.jenis === aktif ? "bg-background/20" : "bg-secondary",
              )}
            >
              {r.jumlah}
            </span>
          </button>
        ))}
      </div>

      {ringkasan.isError || daftar.isError ? (
        <p className="text-destructive text-sm">Gagal memuat antrean.</p>
      ) : daftar.isPending ? (
        <div className="grid gap-3">
          {[0, 1].map((i) => (
            <div key={i} className="bg-secondary h-44 animate-pulse rounded-xl" />
          ))}
        </div>
      ) : daftar.data.length ? (
        <div className="grid gap-3">
          {daftar.data.map((item) => (
            <KartuAntrean key={item.id} jenis={aktif!} item={item} />
          ))}
        </div>
      ) : (
        <div className="text-muted-foreground grid justify-items-center gap-2 rounded-xl border border-dashed px-4 py-10 text-center">
          <Inbox className="size-8" />
          <p className="font-bold">Tidak ada Usulan {label} yang menunggu.</p>
        </div>
      )}
    </section>
  );
}
