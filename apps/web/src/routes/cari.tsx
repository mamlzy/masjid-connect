import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { KOTA } from "@workspace/db/kota";
import { PLACE_KIND_LABEL } from "@workspace/db/label";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { BookOpen, LoaderCircle, MapPin, Search, SearchX, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { AvatarPemateri } from "@/components/avatar-pemateri";
import { orpc } from "@/lib/orpc";
import type { HasilCari } from "@/lib/pemateri";
import { formatJarak, namaPemateri } from "@/lib/tempat";
import { useDebounce } from "@/lib/use-debounce";
import { useLokasiPengunjung } from "@/lib/use-lokasi";

/** Jeda mengetik sebelum mencari, supaya tidak memanggil API tiap huruf. */
const JEDA_MS = 300;
/** Kueri sependek ini belum dicari: hasil trigram 1 huruf tidak berguna. */
const MIN_HURUF = 2;

export const Route = createFileRoute("/cari")({
  validateSearch: (search: Record<string, unknown>): { q?: string } =>
    typeof search.q === "string" && search.q ? { q: search.q } : {},
  head: () => ({ meta: [{ title: "Cari · Masjid Connect" }] }),
  component: HalamanCari,
});

/** Lokasi untuk mengurutkan hasil: GPS bila sudah diizinkan, selain itu kota pilihan. */
function useLokasiPencarian() {
  const gps = useLokasiPengunjung();
  const { data: saya } = useQuery(orpc.profil.saya.queryOptions());
  if (gps) return gps;
  const kota = KOTA.find((k) => k.id === saya?.kota);
  return kota ? { lng: kota.pusat.x, lat: kota.pusat.y } : undefined;
}

function HalamanCari() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [teks, setTeks] = useState(search.q ?? "");
  const kueri = useDebounce(teks.trim(), JEDA_MS);
  const lokasi = useLokasiPencarian();

  // Simpan kueri di URL agar kembali dari hasil tetap menampilkan pencarian yang sama.
  useEffect(() => {
    void navigate({ search: kueri ? { q: kueri } : {}, replace: true });
  }, [kueri, navigate]);

  const cukup = kueri.length >= MIN_HURUF;
  const hasil = useQuery({
    ...orpc.cari.gabungan.queryOptions({ input: { q: kueri, lokasi } }),
    enabled: cukup,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
  const memuat = teks.trim() !== kueri || (cukup && hasil.isFetching);

  return (
    <main className="mx-auto max-w-lg px-4 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <h1 className="text-2xl font-extrabold tracking-tight">Cari</h1>

      <search>
        <form
          className="bg-card shadow-soft focus-within:ring-primary/40 mt-3 flex items-center gap-2 rounded-2xl border px-3.5 focus-within:ring-2"
          onSubmit={(e) => {
            e.preventDefault();
            (document.activeElement as HTMLElement | null)?.blur();
          }}
        >
          {memuat ? (
            <LoaderCircle
              aria-hidden
              className="text-muted-foreground size-5 shrink-0 animate-spin"
            />
          ) : (
            <Search aria-hidden className="text-muted-foreground size-5 shrink-0" />
          )}
          <input
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            aria-label="Cari Pemateri, Tempat, atau kajian"
            placeholder="Cari kajian, pemateri, masjid…"
            value={teks}
            onChange={(e) => setTeks(e.target.value)}
            className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent py-3 text-[15px] font-medium outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {teks ? (
            <button
              type="button"
              aria-label="Hapus pencarian"
              onClick={() => setTeks("")}
              className="text-muted-foreground -mr-1 grid size-8 shrink-0 place-items-center rounded-full"
            >
              <X className="size-4" />
            </button>
          ) : null}
        </form>
      </search>

      <div aria-live="polite" aria-busy={memuat} className="mt-5">
        {!cukup ? (
          <Petunjuk ikon={<Search />}>
            {teks.trim() ? "Ketik minimal 2 huruf." : "Cari Pemateri, Tempat, atau tema kajian."}
            <span className="text-muted-foreground block text-xs">
              Misal "UAH" atau "Istiqlal".
            </span>
          </Petunjuk>
        ) : hasil.isError && !hasil.data ? (
          <Petunjuk ikon={<SearchX />}>
            Pencarian gagal dimuat.
            <Button variant="soft" size="sm" className="mt-2" onClick={() => void hasil.refetch()}>
              Coba lagi
            </Button>
          </Petunjuk>
        ) : !hasil.data ? (
          <KerangkaMemuat />
        ) : (
          <DaftarHasil hasil={hasil.data} kueri={kueri} redup={memuat} />
        )}
      </div>
    </main>
  );
}

function DaftarHasil({ hasil, kueri, redup }: { hasil: HasilCari; kueri: string; redup: boolean }) {
  if (!hasil.pemateri.length && !hasil.tempat.length && !hasil.kajian.length) {
    return (
      <Petunjuk ikon={<SearchX />}>
        Tidak ada hasil untuk "{kueri}".
        <span className="text-muted-foreground block text-xs">
          Coba ejaan lain atau nama lengkap.
        </span>
      </Petunjuk>
    );
  }
  return (
    <div
      className={cn(
        "grid grid-cols-[minmax(0,1fr)] gap-5 transition-opacity",
        redup && "opacity-60",
      )}
    >
      {hasil.pemateri.length ? (
        <Kelompok judul="Pemateri">
          {hasil.pemateri.map((p) => (
            <BarisHasil
              key={p.id}
              to="/pemateri/$id"
              id={p.id}
              ikon={<AvatarPemateri gender={p.gender} className="size-10" />}
              judul={namaPemateri(p)}
              keterangan={[
                p.alias.length ? p.alias.join(", ") : null,
                p.jarakMeter == null ? null : formatJarak(p.jarakMeter),
              ]}
              usulan={p.status === "proposed"}
            />
          ))}
        </Kelompok>
      ) : null}
      {hasil.tempat.length ? (
        <Kelompok judul="Tempat">
          {hasil.tempat.map((t) => (
            <BarisHasil
              key={t.id}
              to="/tempat/$id"
              id={t.id}
              ikon={
                <IkonBulat>
                  <MapPin />
                </IkonBulat>
              }
              judul={t.nama}
              keterangan={[
                PLACE_KIND_LABEL[t.jenis],
                t.alamat,
                t.jarakMeter == null ? null : formatJarak(t.jarakMeter),
              ]}
              usulan={t.status === "proposed"}
            />
          ))}
        </Kelompok>
      ) : null}
      {hasil.kajian.length ? (
        <Kelompok judul="Kajian">
          {hasil.kajian.map((k) => (
            <BarisHasil
              key={k.id}
              to="/tempat/$id"
              id={k.tempat.id}
              ikon={
                <IkonBulat>
                  <BookOpen />
                </IkonBulat>
              }
              judul={k.judul}
              keterangan={[
                k.tema,
                k.pemateri.map(namaPemateri).join(", ") || null,
                k.tempat.nama,
                k.jarakMeter == null ? null : formatJarak(k.jarakMeter),
              ]}
              usulan={k.status === "proposed"}
            />
          ))}
        </Kelompok>
      ) : null}
    </div>
  );
}

function Kelompok({ judul, children }: { judul: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-muted-foreground mb-2 text-xs font-extrabold tracking-wide uppercase">
        {judul}
      </h2>
      <ul className="bg-card shadow-soft divide-y overflow-hidden rounded-xl border">{children}</ul>
    </section>
  );
}

function BarisHasil({
  to,
  id,
  ikon,
  judul,
  keterangan,
  usulan,
}: {
  to: "/pemateri/$id" | "/tempat/$id";
  id: string;
  ikon: ReactNode;
  judul: string;
  keterangan: (string | null)[];
  usulan: boolean;
}) {
  const ket = keterangan.filter(Boolean).join(" · ");
  return (
    <li>
      <Link
        to={to}
        params={{ id }}
        className="active:bg-muted flex items-center gap-3 px-3 py-2.5 transition-colors"
      >
        {ikon}
        <span className="min-w-0 flex-1">
          <span
            className={cn("block truncate text-sm font-bold", usulan && "text-muted-foreground")}
          >
            {judul}
          </span>
          {ket ? <span className="text-muted-foreground block truncate text-xs">{ket}</span> : null}
        </span>
        {usulan ? <Badge variant="usulan">Usulan</Badge> : null}
      </Link>
    </li>
  );
}

function IkonBulat({ children }: { children: ReactNode }) {
  return (
    <span className="bg-primary-soft text-primary-ink grid size-10 shrink-0 place-items-center rounded-full [&>svg]:size-5">
      {children}
    </span>
  );
}

function Petunjuk({ ikon, children }: { ikon: ReactNode; children: ReactNode }) {
  return (
    <div className="text-muted-foreground grid justify-items-center gap-2 pt-10 text-center text-sm font-medium">
      <span className="bg-primary-soft text-primary-ink grid size-14 place-items-center rounded-full [&>svg]:size-6">
        {ikon}
      </span>
      <div className="text-foreground">{children}</div>
    </div>
  );
}

function KerangkaMemuat() {
  return (
    <div aria-label="Memuat hasil" className="grid gap-2">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="bg-card flex items-center gap-3 rounded-xl border px-3 py-2.5">
          <span className="bg-muted size-10 shrink-0 animate-pulse rounded-full" />
          <span className="grid flex-1 gap-1.5">
            <span className="bg-muted h-3.5 w-2/3 animate-pulse rounded" />
            <span className="bg-muted h-3 w-1/3 animate-pulse rounded" />
          </span>
        </div>
      ))}
    </div>
  );
}
