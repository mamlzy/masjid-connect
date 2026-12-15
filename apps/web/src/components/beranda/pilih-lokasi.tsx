import { KOTA, type KotaId } from "@workspace/db/kota";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { LocateFixed, MapPinOff, X } from "lucide-react";

import { Ornamen } from "@/components/ornamen";

/** Chip enam kota pilihan. */
export function PilihanKota({
  kota,
  pilih,
  className,
}: {
  kota: KotaId | null;
  pilih: (kota: KotaId) => void;
  className?: string;
}) {
  return (
    <fieldset
      aria-label="Kota"
      className={cn("m-0 flex flex-wrap gap-1.5 border-0 p-0", className)}
    >
      {KOTA.map((k) => {
        const aktif = k.id === kota;
        return (
          <button
            key={k.id}
            type="button"
            aria-pressed={aktif}
            onClick={() => pilih(k.id)}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs font-bold",
              aktif
                ? "bg-foreground text-background border-transparent"
                : "bg-card text-foreground border-border",
            )}
          >
            {k.nama}
          </button>
        );
      })}
    </fieldset>
  );
}

/**
 * Belum ada lokasi aktif. Izin lokasi diminta hanya lewat tombol di sini (dengan konteks);
 * bila sudah ditolak, tinggal pilih kota.
 */
export function MintaLokasi({
  ditolak,
  mintaIzin,
  pilihKota,
}: {
  ditolak: boolean;
  mintaIzin: () => void;
  pilihKota: (kota: KotaId) => void;
}) {
  return (
    <section className="bg-card shadow-soft relative mx-4 mt-4 overflow-hidden rounded-xl border p-4">
      <Ornamen className="text-primary opacity-[0.07]" />
      <div className="relative grid gap-3">
        <div>
          <h2 className="text-[15px] font-extrabold tracking-tight">
            {ditolak ? "Pilih kotamu" : "Kajian di dekatmu"}
          </h2>
          <p className="text-muted-foreground mt-0.5 text-[13px]">
            {ditolak
              ? "Izin lokasi ditolak. Pilih kota supaya kami bisa menampilkan kajian di sekitarnya."
              : "Izinkan lokasi untuk melihat kajian hari ini yang paling dekat."}
          </p>
        </div>
        {ditolak ? null : (
          <Button onClick={mintaIzin} className="justify-self-start">
            <LocateFixed />
            Izinkan lokasi
          </Button>
        )}
        <div className="grid gap-1.5">
          {ditolak ? null : (
            <span className="text-muted-foreground text-xs font-semibold">Atau pilih kota</span>
          )}
          <PilihanKota kota={null} pilih={pilihKota} />
        </div>
      </div>
    </section>
  );
}

/** Panduan menyalakan lokasi di pengaturan browser (browser tidak mau bertanya lagi). */
export function BannerLokasi({ tutup }: { tutup: () => void }) {
  return (
    <aside className="bg-secondary text-secondary-foreground mx-4 mt-4 flex gap-2.5 rounded-xl p-3 text-xs">
      <MapPinOff className="text-muted-foreground mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="font-bold">Lokasi diblokir di browser</p>
        <p className="text-muted-foreground mt-0.5">
          Ketuk ikon di samping alamat situs, buka <b>Izin</b> atau <b>Setelan situs</b>, ubah{" "}
          <b>Lokasi</b> menjadi <b>Izinkan</b>, lalu muat ulang halaman.
        </p>
      </div>
      <button
        type="button"
        onClick={tutup}
        aria-label="Tutup panduan lokasi"
        className="text-muted-foreground hover:text-foreground -m-1 grid size-7 shrink-0 place-items-center rounded-full"
      >
        <X className="size-4" />
      </button>
    </aside>
  );
}
