import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { JenisLencana } from "@workspace/db/lencana";
import { Card, CardContent } from "@workspace/ui/components/card";
import { cn } from "@workspace/ui/lib/utils";
import {
  Camera,
  ChevronRight,
  Eye,
  Footprints,
  Megaphone,
  NotebookPen,
  Signpost,
  type LucideIcon,
} from "lucide-react";

import { orpc, type Outputs } from "@/lib/orpc";

export type Kontribusiku = Outputs["kontribusi"]["saya"];
export type LencanaSaya = Kontribusiku["lencana"][number];

export const IKON_LENCANA: Record<JenisLencana, LucideIcon> = {
  langkah_pertama: Footprints,
  penunjuk_jalan: Signpost,
  mata_jamaah: Eye,
  pencatat_majelis: NotebookPen,
  juru_foto: Camera,
  penjaga_kabar: Megaphone,
};

/** Medali satu Lencana: emas bila diraih (satu-satunya pemakai emas selain Terverifikasi). */
export function MedaliLencana({
  jenis,
  diraih,
  className,
}: {
  jenis: JenisLencana;
  diraih: boolean;
  className?: string;
}) {
  const Ikon = IKON_LENCANA[jenis];
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-12 shrink-0 place-items-center rounded-full",
        diraih ? "bg-gold-soft text-gold ring-gold/40 ring-1" : "bg-muted text-muted-foreground/50",
        className,
      )}
    >
      <Ikon className="size-[45%]" strokeWidth={2.2} />
    </span>
  );
}

const formatTanggal = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Jakarta",
});

export const tanggalDiraih = (iso: string) => formatTanggal.format(new Date(iso));

/** Kartu ringkas di Profil: keenam medali dan tautan ke Kontribusiku. */
export function RingkasanKontribusi() {
  const { data } = useQuery(orpc.kontribusi.saya.queryOptions());
  const diraih = data?.lencana.filter((l) => l.diraih).length ?? 0;

  return (
    <Card className="py-0">
      <CardContent className="px-0">
        <Link to="/profil/kontribusiku" className="hover:bg-muted/40 grid gap-3 p-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[15px] font-extrabold tracking-tight">Kontribusiku</h2>
            <span className="text-muted-foreground flex items-center gap-0.5 text-xs font-semibold">
              {data ? `${diraih} dari ${data.lencana.length} Lencana` : "Memuat…"}
              <ChevronRight className="size-4" />
            </span>
          </div>
          <div className="flex justify-between gap-1.5">
            {(data?.lencana ?? []).map((l) => (
              <MedaliLencana key={l.jenis} jenis={l.jenis} diraih={l.diraih} className="size-10" />
            ))}
          </div>
        </Link>
      </CardContent>
    </Card>
  );
}
