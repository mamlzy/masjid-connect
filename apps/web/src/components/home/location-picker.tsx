import { CITIES, type CityId } from "@workspace/db/cities";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { LocateFixed, MapPinOff, X } from "lucide-react";

import { Ornament } from "@/components/ornamen";

/** Chips for the six selectable cities. */
export function CityChoice({
  city,
  select,
  className,
}: {
  city: CityId | null;
  select: (city: CityId) => void;
  className?: string;
}) {
  return (
    <fieldset
      aria-label="Kota"
      className={cn("m-0 flex flex-wrap gap-1.5 border-0 p-0", className)}
    >
      {CITIES.map((option) => {
        const active = option.id === city;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={active}
            onClick={() => select(option.id)}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs font-bold",
              active
                ? "bg-foreground text-background border-transparent"
                : "bg-card text-foreground border-border",
            )}
          >
            {option.name}
          </button>
        );
      })}
    </fieldset>
  );
}

/**
 * No active location yet. Location permission is asked only from the button here (with
 * context); once denied, only the city choice is left.
 */
export function AskLocation({
  rejected,
  requestPermission,
  selectCity,
}: {
  rejected: boolean;
  requestPermission: () => void;
  selectCity: (city: CityId) => void;
}) {
  return (
    <section className="bg-card shadow-soft relative mx-4 mt-4 overflow-hidden rounded-xl border p-4">
      <Ornament className="text-primary opacity-[0.07]" />
      <div className="relative grid gap-3">
        <div>
          <h2 className="text-[15px] font-extrabold tracking-tight">
            {rejected ? "Pilih kotamu" : "Kajian di dekatmu"}
          </h2>
          <p className="text-muted-foreground mt-0.5 text-[13px]">
            {rejected
              ? "Izin lokasi ditolak. Pilih kota supaya kami bisa menampilkan kajian di sekitarnya."
              : "Izinkan lokasi untuk melihat kajian hari ini yang paling dekat."}
          </p>
        </div>
        {rejected ? null : (
          <Button onClick={requestPermission} className="justify-self-start">
            <LocateFixed />
            Izinkan lokasi
          </Button>
        )}
        <div className="grid gap-1.5">
          {rejected ? null : (
            <span className="text-muted-foreground text-xs font-semibold">Atau pilih kota</span>
          )}
          <CityChoice city={null} select={selectCity} />
        </div>
      </div>
    </section>
  );
}

/** How to turn location on in the browser settings (the browser won't ask again). */
export function LocationBanner({ close }: { close: () => void }) {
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
        onClick={close}
        aria-label="Tutup panduan lokasi"
        className="text-muted-foreground hover:text-foreground -m-1 grid size-7 shrink-0 place-items-center rounded-full"
      >
        <X className="size-4" />
      </button>
    </aside>
  );
}
