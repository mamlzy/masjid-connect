import { formatJam, tanggalLokal } from "@workspace/jadwal";
import { Button, buttonVariants } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { CalendarPlus, Download, Repeat } from "lucide-react";
import { useId, useState } from "react";

import { TombolBagikan } from "@/components/bagikan/tombol-bagikan";
import { tanggalSesi, urlHalaman } from "@/lib/bagikan";
import {
  bisaBerulang,
  linkGoogleSesi,
  unduhIcsBerulang,
  unduhIcsSesi,
  type TempatKalender,
} from "@/lib/kalender";
import { namaPemateri, type KajianTempat, type SesiTempat } from "@/lib/tempat";

type KajianDasar = Omit<KajianTempat, "sesi">;

/**
 * Tombol Bagikan dan Kalender untuk satu Sesi. Taruh sebagai `children` KartuSesi (detail
 * Tempat, halaman Kajian) atau di kartu Beranda. Kalender: Google Calendar dan .ics untuk Sesi ini, plus .ics
 * berulang untuk Kajian Rutin berjam pasti. Kajian "ba'da" hanya per Sesi.
 */
export function AksiSesi({
  kajian,
  sesi,
  tempat,
  hariIni,
  sebelum,
  kelasBaris = "flex gap-1.5 [&>*]:flex-1",
  kelasTombol,
}: {
  kajian: KajianDasar;
  sesi: SesiTempat;
  tempat: TempatKalender;
  /** Tanggal hari ini di Tempat: awal acara berulang. Default: menurut jam perangkat. */
  hariIni?: string;
  /** Tombol lain di depan baris yang sama, misal Rute. */
  sebelum?: React.ReactNode;
  kelasBaris?: string;
  kelasTombol?: string;
}) {
  const [buka, setBuka] = useState(false);
  const idPanel = useId();

  const isi = () => {
    const jam = `${sesi.perkiraan ? "~" : ""}${formatJam(sesi.jamMulai, tempat.zonaWaktu)}`;
    const pemateri = sesi.pemateri.map(namaPemateri).join(", ");
    return {
      judul: kajian.judul,
      teks: [`*${kajian.judul}*`, pemateri, `${tanggalSesi(sesi)} · ${jam}`, tempat.nama]
        .filter(Boolean)
        .join("\n"),
      url: urlHalaman(`/kajian/${kajian.id}`),
    };
  };

  return (
    <div className="grid gap-1.5">
      <div className={kelasBaris}>
        {sebelum}
        <TombolBagikan isi={isi} variant="soft" size="sm" className={kelasTombol} />
        {sesi.libur ? null : (
          <Button
            type="button"
            variant={buka ? "secondary" : "outline"}
            size="sm"
            className={kelasTombol}
            aria-expanded={buka}
            aria-controls={idPanel}
            onClick={() => setBuka((b) => !b)}
          >
            <CalendarPlus />
            Kalender
          </Button>
        )}
      </div>
      {buka && !sesi.libur ? (
        <div id={idPanel} className="bg-secondary grid gap-1 rounded-[10px] p-1.5">
          <a
            href={linkGoogleSesi(kajian, sesi, tempat)}
            target="_blank"
            rel="noreferrer"
            className={pilihan}
          >
            <CalendarPlus />
            Google Calendar · {tanggalSesi(sesi)}
          </a>
          <button
            type="button"
            className={pilihan}
            onClick={() => unduhIcsSesi(kajian, sesi, tempat)}
          >
            <Download />
            Unduh .ics · {tanggalSesi(sesi)}
          </button>
          {bisaBerulang(kajian) ? (
            <button
              type="button"
              className={pilihan}
              onClick={() =>
                unduhIcsBerulang(
                  kajian,
                  tempat,
                  hariIni ?? tanggalLokal(new Date(), tempat.zonaWaktu),
                )
              }
            >
              <Repeat />
              Unduh .ics berulang (semua Sesi)
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const pilihan = cn(
  buttonVariants({ variant: "ghost", size: "sm" }),
  "bg-card h-9 justify-start font-semibold",
);
