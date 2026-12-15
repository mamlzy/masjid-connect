import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Button, buttonVariants } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";

import { BAGIAN_ADMIN, type IdBagianAdmin } from "@/components/admin/bagian";
import { Ornamen } from "@/components/ornamen";
import { masukDenganGoogle } from "@/lib/auth-client";
import { orpc } from "@/lib/orpc";

interface CariAdmin {
  bagian?: IdBagianAdmin;
  /** Jenis Usulan yang dibuka di bagian Antrean. */
  jenis?: string;
}

/**
 * Panel Admin. Halaman ini hanya menyembunyikan isinya dari non-Admin; aksesnya dijaga
 * di server oleh setiap prosedur `khususAdmin`.
 */
export const Route = createFileRoute("/admin")({
  validateSearch: (search: Record<string, unknown>): CariAdmin => ({
    bagian: BAGIAN_ADMIN.find((b) => b.id === search.bagian)?.id,
    jenis: typeof search.jenis === "string" ? search.jenis : undefined,
  }),
  head: () => ({ meta: [{ title: "Panel Admin · Masjid Connect" }] }),
  component: HalamanAdmin,
});

function HalamanAdmin() {
  const { data: saya, isPending } = useQuery(orpc.profil.saya.queryOptions());

  if (isPending) return null;
  if (!saya) {
    return (
      <Penghalang judul="Masuk dulu" teks="Panel Admin hanya untuk Admin yang sudah masuk.">
        <Button onClick={() => void masukDenganGoogle("/admin")}>Masuk dengan Google</Button>
      </Penghalang>
    );
  }
  if (saya.peran !== "admin") {
    return (
      <Penghalang judul="Khusus Admin" teks="Akunmu tidak punya akses ke panel ini.">
        <Link to="/" className={buttonVariants({ variant: "soft" })}>
          Kembali ke Beranda
        </Link>
      </Penghalang>
    );
  }
  return <Panel />;
}

function Panel() {
  const { bagian: idBagian } = Route.useSearch();
  const bagian = BAGIAN_ADMIN.find((b) => b.id === idBagian) ?? BAGIAN_ADMIN[0];
  const lencana = useLencanaBagian();

  return (
    <main className="mx-auto max-w-5xl">
      <header className="bg-primary text-primary-foreground relative overflow-hidden px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-5 md:mt-4 md:rounded-2xl md:px-6">
        <Ornamen />
        <p className="relative text-xs font-bold tracking-wide uppercase opacity-80">
          Masjid Connect
        </p>
        <h1 className="relative text-2xl font-extrabold tracking-tight">Panel Admin</h1>
      </header>

      <div className="md:grid md:grid-cols-[220px_1fr] md:gap-6 md:pt-6">
        <nav
          aria-label="Bagian panel Admin"
          className="bg-background/95 sticky top-0 z-10 border-b backdrop-blur md:static md:self-start md:border-0 md:bg-transparent"
        >
          <ul className="flex gap-1 overflow-x-auto px-4 py-2 md:grid md:px-0 md:py-0">
            {BAGIAN_ADMIN.map((b) => {
              const aktif = b.id === bagian.id;
              const jumlah = lencana[b.id];
              return (
                <li key={b.id} className="shrink-0">
                  <Link
                    to="/admin"
                    search={{ bagian: b.id }}
                    aria-current={aktif ? "page" : undefined}
                    className={cn(
                      "flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-bold whitespace-nowrap transition-colors",
                      aktif
                        ? "bg-primary-soft text-primary-ink"
                        : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                    )}
                  >
                    <b.ikon className="size-4" />
                    {b.label}
                    {jumlah ? (
                      <span className="bg-primary text-primary-foreground ml-auto min-w-5 rounded-full px-1.5 text-center text-xs tabular-nums">
                        {jumlah}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <section className="px-4 pt-5 pb-8 md:px-0 md:pt-0" aria-labelledby="judul-bagian">
          <h2 id="judul-bagian" className="text-xl font-extrabold tracking-tight">
            {bagian.label}
          </h2>
          <p className="text-muted-foreground mb-4 text-sm">{bagian.keterangan}</p>
          <bagian.Isi />
        </section>
      </div>
    </main>
  );
}

/** Angka di navigasi: Usulan menunggu dan akun Ditahan yang belum ditinjau. */
function useLencanaBagian(): Partial<Record<IdBagianAdmin, number>> {
  const antrean = useQuery(orpc.admin.antrean.ringkasan.queryOptions());
  const ditahan = useQuery(orpc.admin.ditahan.daftar.queryOptions());
  const laporan = useQuery(orpc.admin.laporan.daftar.queryOptions());
  const fotoPemateri = useQuery(orpc.admin.fotoPemateri.daftar.queryOptions());
  return {
    antrean: antrean.data?.reduce((n, r) => n + r.jumlah, 0),
    laporan: laporan.data?.length,
    "foto-pemateri": fotoPemateri.data?.length,
    ditahan: ditahan.data?.filter((a) => !a.dipertahankan).length,
  };
}

function Penghalang({
  judul,
  teks,
  children,
}: {
  judul: string;
  teks: string;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto grid max-w-lg justify-items-center gap-3 px-4 pt-20 text-center">
      <ShieldAlert className="text-muted-foreground size-10" />
      <h1 className="text-2xl font-extrabold">{judul}</h1>
      <p className="text-muted-foreground">{teks}</p>
      {children}
    </main>
  );
}
