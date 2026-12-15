import type { NamaSholat } from "@workspace/jadwal";
import { ChevronDown, MapPin } from "lucide-react";
import type * as React from "react";

import { Ornamen } from "@/components/ornamen";
import { NAMA_SHOLAT } from "@/lib/tempat";
import { formatHitungMundur } from "@/lib/use-sekarang";

export type SholatTampil = { sholat: NamaSholat; jam: string; waktu: number };

/** Header Beranda varian A: lokasi, salam, dan kartu sholat berikutnya. */
export function KepalaBeranda({
  lokasi,
  gantiLokasi,
  sholat,
  sekarang,
  children,
}: {
  /** Nama lokasi aktif, atau null bila belum ada. */
  lokasi: string | null;
  gantiLokasi: () => void;
  sholat: SholatTampil | null;
  sekarang: number | null;
  /** Panel tambahan di dalam header (pemilih kota). */
  children?: React.ReactNode;
}) {
  return (
    <header className="bg-primary text-primary-foreground relative overflow-hidden rounded-b-[28px] px-[18px] pt-[max(0.75rem,env(safe-area-inset-top))] pb-[22px]">
      <Ornamen className="text-white opacity-[0.09]" />
      <div className="relative">
        <button
          type="button"
          onClick={gantiLokasi}
          className="-mx-1 flex items-center gap-1 rounded-md px-1 py-0.5 text-xs font-semibold opacity-85 hover:opacity-100 focus-visible:ring-2 focus-visible:ring-current/40 focus-visible:outline-none"
        >
          <MapPin className="size-3.5" />
          {lokasi ?? "Pilih lokasi"}
          <ChevronDown className="size-3.5" />
          <span className="sr-only">(ganti lokasi)</span>
        </button>
        <h1 className="mt-2 mb-3.5 text-[21px] font-extrabold tracking-tight">
          Assalamu&apos;alaikum
        </h1>
        {sholat ? (
          <div className="flex items-center justify-between rounded-2xl bg-white/16 px-3.5 py-2.5 dark:bg-black/16">
            <div>
              <div className="text-[11px] font-semibold opacity-85">Sholat berikutnya</div>
              <b className="text-lg">
                {NAMA_SHOLAT[sholat.sholat]} {sholat.jam}
              </b>
            </div>
            {sekarang ? (
              <div className="text-right text-xs font-bold">
                {formatHitungMundur(sholat.waktu - sekarang)}
                <br />
                <span className="font-medium opacity-80">lagi</span>
              </div>
            ) : null}
          </div>
        ) : null}
        {children}
      </div>
    </header>
  );
}
