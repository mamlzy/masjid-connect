import { Link } from "@tanstack/react-router";
import { Badge } from "@workspace/ui/components/badge";
import { cn } from "@workspace/ui/lib/utils";
import { BadgeCheck, Radio } from "lucide-react";

import { AvatarPemateri } from "@/components/avatar-pemateri";
import type { Outputs } from "@/lib/orpc";
import { formatTanggalPendek, NAMA_SHOLAT, namaPemateri } from "@/lib/tempat";

export type SesiDiArea = Outputs["sesi"]["diArea"]["sesi"][number];

/** Kartu kecil di bottom sheet Peta (prototipe varian B): jam, judul, Pemateri, Tempat. */
export function KartuSesiArea({
  item,
  tampilkanTanggal,
}: {
  item: SesiDiArea;
  /** Daftar lebih dari satu hari: sebut tanggalnya. */
  tampilkanTanggal: boolean;
}) {
  const { kajian, sesi, tempat } = item;
  const usulan = kajian.status === "usulan" || tempat.status === "usulan";
  const bada =
    kajian.waktu.jenis === "bada" && !sesi.perubahan.some((p) => p.jenis === "ganti_jam")
      ? NAMA_SHOLAT[kajian.waktu.sholat]
      : null;
  const jam = `${sesi.perkiraan ? "~" : ""}${sesi.jamMulai} ${tempat.zonaWaktu}`;
  const pemateri = sesi.pemateri;
  return (
    <Link
      to="/kajian/$id"
      params={{ id: kajian.id }}
      className={cn(
        "bg-card grid w-60 gap-1.5 rounded-xl border p-3 text-left",
        usulan ? "border-dashed bg-transparent" : "shadow-soft",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <b
          className={cn(
            "text-primary-ink truncate text-xs",
            usulan && "text-muted-foreground",
            sesi.libur && "line-through opacity-55",
          )}
        >
          {tampilkanTanggal ? `${formatTanggalPendek(sesi.tanggal)} · ` : null}
          {bada ? `Ba'da ${bada} · ${jam}` : jam}
        </b>
        {usulan ? (
          <Badge variant="usulan">Usulan</Badge>
        ) : (
          <Badge variant="terverifikasi" aria-label="Terverifikasi">
            <BadgeCheck />
          </Badge>
        )}
      </div>
      <h3
        className={cn(
          "line-clamp-2 text-sm leading-snug font-extrabold",
          sesi.libur && "line-through opacity-55",
        )}
      >
        {kajian.judul}
      </h3>
      <div className="flex min-w-0 items-center gap-2">
        {pemateri.length ? (
          <AvatarPemateri gender={pemateri[0]!.gender} className="size-7" />
        ) : null}
        <div className="min-w-0 text-xs">
          {pemateri.length ? (
            <b className="block truncate">{pemateri.map(namaPemateri).join(", ")}</b>
          ) : null}
          <span className="text-muted-foreground block truncate">{tempat.nama}</span>
        </div>
      </div>
      {sesi.libur || kajian.linkLive || kajian.audiens === "muslimah" ? (
        <div className="flex flex-wrap gap-1">
          {sesi.libur ? <Badge variant="destructive">Libur</Badge> : null}
          {kajian.audiens === "muslimah" ? <Badge variant="outline">Khusus muslimah</Badge> : null}
          {kajian.linkLive ? (
            <Badge variant="outline">
              <Radio />
              Live
            </Badge>
          ) : null}
        </div>
      ) : null}
    </Link>
  );
}
