import { Link } from "@tanstack/react-router";
import { formatJam, type ZonaWaktu } from "@workspace/jadwal";
import { Badge } from "@workspace/ui/components/badge";
import { buttonVariants } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { BadgeCheck, CalendarOff, Clock, MapPin, Radio, Repeat2 } from "lucide-react";

import { AvatarInisial } from "@/components/avatar-inisial";
import { AvatarPemateri } from "@/components/avatar-pemateri";
import {
  formatTanggalPendek,
  NAMA_SHOLAT,
  namaPemateri,
  type KajianTempat,
  type PemateriRingkas,
  type SesiTempat,
} from "@/lib/tempat";

const AUDIENS = { muslimah: "Khusus muslimah", ikhwan: "Khusus ikhwan" } as const;

/**
 * Satu Sesi sebuah Kajian, termasuk libur dan ganti Pemateri. Di luar Detail Tempat
 * (misal Kajianku), isi `tempat` agar nama Tempat tampil; `children` untuk tombol aksi.
 */
export function KartuSesi({
  kajian,
  sesi,
  zonaTempat,
  zonaPengunjung,
  tempat,
  className,
  children,
}: {
  kajian: Omit<KajianTempat, "sesi">;
  sesi: SesiTempat;
  zonaTempat: ZonaWaktu;
  zonaPengunjung: ZonaWaktu | null;
  tempat?: { id: string; nama: string };
  className?: string;
  children?: React.ReactNode;
}) {
  const usulan = kajian.status === "usulan";
  const gantiJam = sesi.perubahan.find((p) => p.jenis === "ganti_jam");
  const jam = `${sesi.perkiraan ? "~" : ""}${formatJam(sesi.jamMulai, zonaTempat, zonaPengunjung)}`;
  const label =
    kajian.waktu.jenis === "bada" && !gantiJam
      ? `Ba'da ${NAMA_SHOLAT[kajian.waktu.sholat]} · ${jam}`
      : jam;

  return (
    <article
      className={cn(
        "bg-card grid gap-1.5 rounded-xl border p-3",
        usulan ? "border-dashed bg-transparent" : "shadow-soft",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className={cn(
            "text-primary-ink text-xs font-extrabold tracking-wide uppercase",
            usulan && "text-muted-foreground",
            sesi.libur && "line-through opacity-55",
          )}
        >
          {label}
        </span>
        {usulan ? (
          <Badge variant="usulan">Belum terverifikasi</Badge>
        ) : (
          <Badge variant="terverifikasi">
            <BadgeCheck />
            Terverifikasi
          </Badge>
        )}
      </div>

      <h4
        className={cn(
          "text-[15px] leading-snug font-extrabold",
          usulan && "text-muted-foreground",
          sesi.libur && "line-through opacity-55",
        )}
      >
        <Link to="/kajian/$id" params={{ id: kajian.id }} className="hover:underline">
          {kajian.judul}
        </Link>
      </h4>
      {kajian.tema ? <p className="text-muted-foreground -mt-1 text-xs">{kajian.tema}</p> : null}

      <BarisPemateri pemateri={sesi.pemateri} semula={sesi.pemateriSemula} redup={sesi.libur} />
      {tempat ? (
        <Link
          to="/tempat/$id"
          params={{ id: tempat.id }}
          className="text-muted-foreground flex items-center gap-1 text-xs font-semibold hover:underline"
        >
          <MapPin className="size-3.5 shrink-0" />
          {tempat.nama}
        </Link>
      ) : null}

      {kajian.audiens !== "umum" || kajian.linkLive ? (
        <div className="flex flex-wrap gap-1.5">
          {kajian.audiens !== "umum" ? <Badge>{AUDIENS[kajian.audiens]}</Badge> : null}
          {kajian.linkLive ? (
            <a
              href={kajian.linkLive}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({
                variant: "soft",
                size: "sm",
                className: "h-6 rounded-full px-2.5",
              })}
            >
              <Radio />
              Ada live
            </a>
          ) : null}
        </div>
      ) : null}

      {sesi.libur ? (
        <Pemberitahuan jenis="libur" status={statusPerubahan(sesi, "libur")}>
          <CalendarOff />
          Libur {formatTanggalPendek(sesi.tanggal)}
        </Pemberitahuan>
      ) : null}
      {sesi.pemateriSemula ? (
        <Pemberitahuan jenis="ganti" status={statusPerubahan(sesi, "ganti_pemateri")}>
          <Repeat2 />
          Ganti Pemateri
        </Pemberitahuan>
      ) : null}
      {gantiJam ? (
        <Pemberitahuan jenis="ganti" status={gantiJam.status}>
          <Clock />
          Jam berubah
          {kajian.waktu.jenis === "jam" ? ` dari ${kajian.waktu.jam}` : ""}
        </Pemberitahuan>
      ) : null}

      {kajian.catatan ? <p className="text-muted-foreground text-xs">{kajian.catatan}</p> : null}
      {children}
    </article>
  );
}

function statusPerubahan(sesi: SesiTempat, jenis: SesiTempat["perubahan"][number]["jenis"]) {
  // Perubahan terakhir yang berlaku menentukan label.
  return sesi.perubahan.findLast((p) => p.jenis === jenis)?.status ?? "terverifikasi";
}

function Pemberitahuan({
  jenis,
  status,
  children,
}: {
  jenis: "libur" | "ganti";
  status: "usulan" | "terverifikasi";
  children: React.ReactNode;
}) {
  return (
    <p
      className={cn(
        "flex items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-xs font-semibold [&>svg]:size-3.5 [&>svg]:shrink-0",
        jenis === "libur" ? "bg-destructive/10 text-destructive" : "bg-gold-soft text-gold",
      )}
    >
      {children}
      {status === "usulan" ? (
        <span className="font-medium opacity-80">· info jamaah, belum terverifikasi</span>
      ) : null}
    </p>
  );
}

const daftarNama = (daftar: PemateriRingkas[]) => daftar.map(namaPemateri).join(", ");

/** Avatar dan nama Pemateri efektif; Pemateri semula dicoret bila Sesi ganti Pemateri. */
export function BarisPemateri({
  pemateri,
  semula,
  redup,
}: {
  pemateri: PemateriRingkas[];
  semula: PemateriRingkas[] | null;
  redup: boolean;
}) {
  if (!pemateri.length && !semula?.length) return null;
  return (
    <div className={cn("flex items-center gap-2", redup && "opacity-55")}>
      {pemateri.length === 1 ? (
        <AvatarPemateri gender={pemateri[0]!.gender} />
      ) : (
        // Beberapa Pemateri: tumpukan avatar inisial, karena tempatnya sempit.
        <span className="flex -space-x-1">
          {pemateri.slice(0, 3).map((p) => (
            <AvatarInisial
              key={p.id}
              nama={p.nama}
              className="ring-card size-7 text-[10px] ring-2"
            />
          ))}
        </span>
      )}
      <span className="text-xs">
        {semula ? (
          <>
            <s className="text-muted-foreground">{daftarNama(semula)}</s>{" "}
            <b className="font-bold">{daftarNama(pemateri) || "Tanpa Pemateri"}</b>
          </>
        ) : (
          <span className="font-semibold">{daftarNama(pemateri)}</span>
        )}
      </span>
    </div>
  );
}
