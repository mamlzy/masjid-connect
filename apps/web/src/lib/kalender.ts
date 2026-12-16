import { PRAYER_LABEL } from "@workspace/db/label";
import {
  aturanBerulang,
  icsBerulang,
  icsSesi,
  linkGoogleCalendar,
  type AcaraSesi,
  type ZonaWaktu,
} from "@workspace/jadwal";

import { urlHalaman } from "@/lib/bagikan";
import { namaPemateri, type KajianTempat, type SesiTempat } from "@/lib/tempat";

/** Kajian tanpa daftar Sesi (bentuk yang diterima KartuSesi). */
type KajianDasar = Omit<KajianTempat, "sesi">;

/** Tempat secukupnya untuk acara kalender. */
export type TempatKalender = { nama: string; alamat: string | null; zonaWaktu: ZonaWaktu };

const lokasi = (tempat: TempatKalender) => [tempat.nama, tempat.alamat].filter(Boolean).join(", ");

/** Acara kalender untuk satu Sesi (Pemateri efektif, jam setelah Perubahan). */
export function acaraSesi(
  kajian: KajianDasar,
  sesi: SesiTempat,
  tempat: TempatKalender,
): AcaraSesi {
  const url = urlHalaman(`/kajian/${kajian.id}`);
  const pemateri = sesi.pemateri.map(namaPemateri).join(", ");
  return {
    uid: `sesi-${kajian.id}-${sesi.tanggal}@masjid-connect`,
    judul: kajian.judul,
    deskripsi: [
      pemateri && `Pemateri: ${pemateri}`,
      kajian.tema,
      sesi.perkiraan && kajian.waktu.kind === "after_prayer"
        ? `Ba'da ${PRAYER_LABEL[kajian.waktu.prayer]}, jam perkiraan`
        : null,
      url,
    ]
      .filter(Boolean)
      .join("\n"),
    lokasi: lokasi(tempat),
    url,
    mulai: new Date(sesi.mulai),
  };
}

/** Kajian ini bisa ditambahkan sebagai acara berulang (Rutin berjam pasti). */
export function bisaBerulang(kajian: KajianDasar): boolean {
  return aturanBerulang(kajian.pola, kajian.waktu) !== null;
}

export function linkGoogleSesi(kajian: KajianDasar, sesi: SesiTempat, tempat: TempatKalender) {
  return linkGoogleCalendar(acaraSesi(kajian, sesi, tempat));
}

export function unduhIcsSesi(kajian: KajianDasar, sesi: SesiTempat, tempat: TempatKalender) {
  unduh(
    `${slug(kajian.judul)}-${sesi.tanggal}`,
    icsSesi(acaraSesi(kajian, sesi, tempat), new Date()),
  );
}

/** .ics berulang mulai `mulaiDari` (hari ini di Tempat). Pemateri tetap menurut pola. */
export function unduhIcsBerulang(kajian: KajianDasar, tempat: TempatKalender, mulaiDari: string) {
  const url = urlHalaman(`/kajian/${kajian.id}`);
  const pemateri = kajian.pemateri.map(namaPemateri).join(", ");
  const ics = icsBerulang(
    {
      uid: `kajian-${kajian.id}@masjid-connect`,
      judul: kajian.judul,
      deskripsi: [pemateri && `Pemateri: ${pemateri}`, kajian.tema, url].filter(Boolean).join("\n"),
      lokasi: lokasi(tempat),
      url,
      pola: kajian.pola,
      waktu: kajian.waktu,
      zonaWaktu: tempat.zonaWaktu,
      mulaiDari,
    },
    new Date(),
  );
  if (ics) unduh(slug(kajian.judul), ics);
}

function slug(teks: string): string {
  return (
    teks
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "kajian"
  );
}

function unduh(nama: string, isi: string) {
  const url = URL.createObjectURL(new Blob([isi], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${nama}.ics`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
