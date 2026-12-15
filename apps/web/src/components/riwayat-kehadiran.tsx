import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { hariDari, namaHari } from "@workspace/jadwal";
import { Card, CardContent } from "@workspace/ui/components/card";
import { CalendarCheck } from "lucide-react";
import { useState } from "react";

import { orpc } from "@/lib/orpc";
import { formatTanggalPendek } from "@/lib/tempat";

const AWAL = 5;

/** Riwayat Kehadiran Pengguna yang login. Hanya pemiliknya yang bisa melihat. */
export function RiwayatKehadiran() {
  const { data: riwayat, isPending } = useQuery(orpc.kehadiran.riwayat.queryOptions());
  const [semua, setSemua] = useState(false);
  const tampil = semua ? riwayat : riwayat?.slice(0, AWAL);

  return (
    <Card>
      <CardContent className="grid gap-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[15px] font-extrabold tracking-tight">Riwayat Kehadiran</h2>
          {riwayat?.length ? (
            <span className="text-muted-foreground text-xs font-semibold">
              {riwayat.length} Sesi
            </span>
          ) : null}
        </div>
        {isPending ? (
          <p className="text-muted-foreground text-sm">Memuat…</p>
        ) : !tampil?.length ? (
          <p className="text-muted-foreground text-sm">
            Belum ada. Tekan "Saya hadir" di Kajianku setelah kajian dimulai.
          </p>
        ) : (
          <ul className="grid gap-2.5">
            {tampil.map((k) => (
              <li key={`${k.kajian.id}-${k.tanggal}`} className="flex items-start gap-2.5">
                <span className="bg-primary-soft text-primary-ink grid size-8 shrink-0 place-items-center rounded-full">
                  <CalendarCheck className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">{k.kajian.judul}</p>
                  <p className="text-muted-foreground truncate text-xs">
                    {namaHari(hariDari(k.tanggal))}, {formatTanggalPendek(k.tanggal)} ·{" "}
                    <Link to="/tempat/$id" params={{ id: k.tempat.id }} className="hover:underline">
                      {k.tempat.nama}
                    </Link>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
        {riwayat && riwayat.length > AWAL && !semua ? (
          <button
            type="button"
            className="text-primary-ink justify-self-start text-xs font-bold"
            onClick={() => setSemua(true)}
          >
            Lihat semua
          </button>
        ) : null}
        <p className="text-muted-foreground text-xs">Hanya kamu yang bisa melihat ini.</p>
      </CardContent>
    </Card>
  );
}
