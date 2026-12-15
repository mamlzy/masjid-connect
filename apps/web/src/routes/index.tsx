import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { TEMPAT_CONTOH } from "@workspace/db/contoh";
import { Badge } from "@workspace/ui/components/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card";
import { BadgeCheck, MapPin } from "lucide-react";

import { orpc } from "@/lib/orpc";

// Until Beranda gets its real content, it shows the seeded Tempat contoh.
const tempatContoh = orpc.tempat.detail.queryOptions({ input: { id: TEMPAT_CONTOH.id } });

export const Route = createFileRoute("/")({
  loader: ({ context }) => context.queryClient.prefetchQuery(tempatContoh),
  component: Beranda,
});

const JENIS = {
  masjid: "Masjid",
  musholla: "Musholla",
  gedung: "Gedung",
  ruang_terbuka: "Ruang Terbuka",
} as const;

function Beranda() {
  const { data: tempat, isPending, isError } = useQuery(tempatContoh);

  return (
    <main>
      <header className="bg-primary text-primary-foreground rounded-b-3xl px-5 pt-8 pb-6">
        <p className="text-sm font-semibold opacity-85">Assalamu&apos;alaikum</p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Masjid Connect</h1>
      </header>

      <section className="mx-auto max-w-lg px-4 pt-5">
        <h2 className="mb-2.5 text-[15px] font-extrabold tracking-tight">Tempat contoh</h2>
        {isPending ? (
          <Card>
            <CardContent className="text-muted-foreground">Memuat…</CardContent>
          </Card>
        ) : isError ? (
          <Card>
            <CardContent className="text-destructive">Gagal memuat Tempat.</CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge>{JENIS[tempat.jenis]}</Badge>
                {tempat.status === "terverifikasi" ? (
                  <Badge variant="terverifikasi">
                    <BadgeCheck />
                    Terverifikasi
                  </Badge>
                ) : (
                  <Badge variant="usulan">Belum terverifikasi</Badge>
                )}
              </div>
              <CardTitle className="mt-1 text-lg">
                <Link to="/tempat/$id" params={{ id: tempat.id }} className="hover:underline">
                  {tempat.nama}
                </Link>
              </CardTitle>
              {tempat.alamat ? (
                <CardDescription className="flex gap-1">
                  <MapPin className="mt-0.5 size-4 shrink-0" />
                  {tempat.alamat}
                </CardDescription>
              ) : null}
            </CardHeader>
          </Card>
        )}
      </section>
    </main>
  );
}
