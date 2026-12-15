import { Link } from "@tanstack/react-router";
import { formatJam, type ZonaWaktu } from "@workspace/jadwal";
import { Badge } from "@workspace/ui/components/badge";
import { buttonVariants } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { BadgeCheck, CalendarPlus, Navigation, Radio, Share2 } from "lucide-react";

import { AvatarPemateri } from "@/components/avatar-pemateri";
import { BarisPemateri } from "@/components/tempat/kartu-sesi";
import type { Outputs } from "@/lib/orpc";
import { formatJarak, linkRute, NAMA_SHOLAT, namaPemateri } from "@/lib/tempat";

export type HasilSekitar = Outputs["sesi"]["sekitar"];
export type SesiSekitar = HasilSekitar["sesi"][number];

const AUDIENS = { umum: "Umum", muslimah: "Khusus muslimah", ikhwan: "Khusus ikhwan" } as const;

/** Kajian atau Tempat-nya masih Usulan: tampil redup. */
const masihUsulan = (s: SesiSekitar) =>
  s.kajian.status === "usulan" || s.tempat.status === "usulan";

const gantiJam = (s: SesiSekitar) => s.sesi.perubahan.some((p) => p.jenis === "ganti_jam");
const bada = (s: SesiSekitar) =>
  s.kajian.waktu.jenis === "bada" && !gantiJam(s) ? s.kajian.waktu.sholat : null;

/** "BA'DA MAGHRIB · ~18:15 WIB" atau "19:30 WITA (18:30 WIB)". */
function labelJam(s: SesiSekitar, zonaPengunjung: ZonaWaktu | null) {
  const jam = `${s.sesi.perkiraan ? "~" : ""}${formatJam(s.sesi.jamMulai, s.tempat.zonaWaktu, zonaPengunjung)}`;
  const sholat = bada(s);
  return sholat ? `Ba'da ${NAMA_SHOLAT[sholat]} · ${jam}` : jam;
}

function LencanaStatus({ usulan }: { usulan: boolean }) {
  return usulan ? (
    <Badge variant="usulan">Belum terverifikasi</Badge>
  ) : (
    <Badge variant="terverifikasi">
      <BadgeCheck />
      Terverifikasi
    </Badge>
  );
}

/** Kartu besar "Sebentar lagi di dekatmu". */
export function SorotanSesi({
  item,
  zonaPengunjung,
}: {
  item: SesiSekitar;
  zonaPengunjung: ZonaWaktu | null;
}) {
  const { kajian, sesi, tempat } = item;
  const usulan = masihUsulan(item);
  const pemateri = sesi.pemateri;
  return (
    <article
      className={cn(
        "bg-card mx-4 rounded-xl border p-4",
        usulan ? "border-dashed bg-transparent" : "shadow-soft",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className={cn(
            "text-primary-ink text-[12.5px] font-extrabold uppercase",
            usulan && "text-muted-foreground",
          )}
        >
          {labelJam(item, zonaPengunjung)}
        </span>
        <LencanaStatus usulan={usulan} />
      </div>
      <h3
        className={cn(
          "mt-1.5 mb-2.5 text-lg leading-snug font-extrabold tracking-tight",
          usulan && "text-muted-foreground",
        )}
      >
        <Link to="/tempat/$id" params={{ id: tempat.id }} className="hover:underline">
          {kajian.judul}
        </Link>
      </h3>
      <div className="flex items-center gap-2">
        {pemateri.length ? <AvatarPemateri gender={pemateri[0]!.gender} /> : null}
        <div className="min-w-0">
          {pemateri.length ? (
            <b className="block text-[13px]">
              {sesi.pemateriSemula ? (
                <s className="text-muted-foreground mr-1 font-medium">
                  {sesi.pemateriSemula.map(namaPemateri).join(", ")}
                </s>
              ) : null}
              {pemateri.map(namaPemateri).join(", ")}
            </b>
          ) : null}
          <span className="text-muted-foreground block text-xs">
            {tempat.nama} · {formatJarak(item.jarakMeter)}
          </span>
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {kajian.linkLive ? (
          <a
            href={kajian.linkLive}
            target="_blank"
            rel="noreferrer"
            className="bg-primary-soft text-primary-ink inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold [&>svg]:size-3.5"
          >
            <Radio />
            Ada live
          </a>
        ) : null}
        <Badge variant="outline">{AUDIENS[kajian.audiens]}</Badge>
      </div>
      <div className="mt-3.5 grid grid-cols-[1.3fr_1fr_1fr] gap-2">
        <a
          href={linkRute(tempat.lokasi).googleMaps}
          target="_blank"
          rel="noreferrer"
          className={buttonVariants({ className: "h-9 px-3 text-[12.5px]" })}
        >
          <Navigation />
          Rute
        </a>
        {/* Bagikan dan Kalender diaktifkan oleh tiket share/kalender (#17). */}
        <button
          type="button"
          disabled
          title="Segera hadir"
          className={buttonVariants({ variant: "soft", className: "h-9 px-3 text-[12.5px]" })}
        >
          <Share2 />
          Bagikan
        </button>
        <button
          type="button"
          disabled
          title="Segera hadir"
          className={buttonVariants({
            variant: "secondary",
            className: "h-9 px-3 text-[12.5px]",
          })}
        >
          <CalendarPlus />
          Kalender
        </button>
      </div>
    </article>
  );
}

/** Satu baris di daftar "Hari ini di sekitarmu". */
export function KartuSesiSekitar({
  item,
  sedangBerlangsung,
}: {
  item: SesiSekitar;
  sedangBerlangsung: boolean;
}) {
  const { kajian, sesi, tempat } = item;
  const usulan = masihUsulan(item);
  const sholat = bada(item);
  return (
    <Link to="/tempat/$id" params={{ id: tempat.id }} className="block rounded-xl">
      <article
        className={cn(
          "bg-card grid grid-cols-[54px_1fr] gap-2.5 rounded-xl border p-3",
          usulan ? "border-dashed bg-transparent" : "shadow-soft",
        )}
      >
        <div
          className={cn(
            "bg-primary-soft text-primary-ink self-start rounded-lg py-2 text-center text-[13px] font-extrabold",
            usulan && "bg-secondary text-muted-foreground",
            sesi.libur && "line-through opacity-55",
          )}
        >
          {sesi.perkiraan ? "~" : ""}
          {sesi.jamMulai}
          <small className="block text-[9.5px] font-semibold opacity-80">
            {sholat ? `ba'da ${NAMA_SHOLAT[sholat]}` : tempat.zonaWaktu}
          </small>
        </div>
        <div className="min-w-0">
          <h4
            className={cn(
              "mb-1 text-[13.5px] leading-snug font-bold",
              usulan && "text-muted-foreground",
              sesi.libur && "line-through opacity-55",
            )}
          >
            {kajian.judul}
          </h4>
          <div className="mb-1.5">
            <BarisPemateri
              pemateri={sesi.pemateri}
              semula={sesi.pemateriSemula}
              redup={sesi.libur}
            />
          </div>
          <p className="text-muted-foreground mb-1.5 text-[11.5px]">
            {tempat.nama} · {formatJarak(item.jarakMeter)}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {sesi.libur ? (
              <Badge variant="destructive">Libur</Badge>
            ) : sedangBerlangsung ? (
              <Badge>Sedang berlangsung</Badge>
            ) : null}
            {sesi.pemateriSemula && !sesi.libur ? (
              <Badge variant="outline">Ganti Pemateri</Badge>
            ) : null}
            {gantiJam(item) && !sesi.libur ? <Badge variant="outline">Jam berubah</Badge> : null}
            <LencanaStatus usulan={usulan} />
          </div>
        </div>
      </article>
    </Link>
  );
}
