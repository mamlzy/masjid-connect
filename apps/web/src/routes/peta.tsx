import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Badge } from "@workspace/ui/components/badge";
import { Button, buttonVariants } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { BadgeCheck, ChevronRight, MapPin, MapPinPlus, Navigation, Radio, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { PetaTempat, type Pandangan } from "@/components/peta/peta-tempat";
import { useHanyaTerverifikasi } from "@/lib/hanya-terverifikasi";
import { orpc } from "@/lib/orpc";
import type { Outputs } from "@/lib/orpc";
import { useTema } from "@/lib/peta/use-tema";
import { linkRute } from "@/lib/tempat";

import mapCss from "maplibre-gl/dist/maplibre-gl.css?url";

export const Route = createFileRoute("/peta")({
  head: () => ({
    meta: [{ title: "Peta · Masjid Connect" }],
    links: [{ rel: "stylesheet", href: mapCss }],
  }),
  component: Peta,
});

const JENIS = {
  masjid: "Masjid",
  musholla: "Musholla",
  gedung: "Gedung",
  ruang_terbuka: "Ruang Terbuka",
} as const;

// "Terverifikasi" sudah tersambung ke API; chip lain baru tampilan.
const FILTER = [
  { id: "terverifikasi", label: "Terverifikasi", icon: <BadgeCheck /> },
  { id: "hari-ini", label: "Hari ini" },
  { id: "muslimah", label: "Khusus muslimah" },
  { id: "malam", label: "Malam" },
  { id: "live", label: "Live", icon: <Radio /> },
] as const;

type IdFilter = (typeof FILTER)[number]["id"];

type PinTempat = Outputs["peta"]["tempat"]["tempat"][number];
const TANPA_TEMPAT: PinTempat[] = [];
const TANPA_CLUSTER: Outputs["peta"]["tempat"]["cluster"] = [];

const PANDANGAN_KOSONG: Pandangan = {
  batas: { barat: 0, selatan: 0, timur: 1, utara: 1 },
  zoom: 0,
};

function Peta() {
  const tema = useTema();
  const [pandangan, setPandangan] = useState<Pandangan | null>(null);
  // Titik tengah yang terlihat (di atas sheet), titik awal pin "Usulkan Tempat".
  const [tengah, setTengah] = useState<{ lng: number; lat: number } | null>(null);
  const [filterLain, setFilter] = useState<Set<IdFilter>>(() => new Set(["hari-ini"]));
  const [hanyaTerverifikasi, setHanyaTerverifikasi] = useHanyaTerverifikasi();
  const filter = new Set(filterLain);
  if (hanyaTerverifikasi) filter.add("terverifikasi");
  const ubahFilter = (id: IdFilter, aktif: boolean) => {
    if (id === "terverifikasi") return setHanyaTerverifikasi(aktif);
    setFilter((lama) => {
      const baru = new Set(lama);
      if (aktif) baru.add(id);
      else baru.delete(id);
      return baru;
    });
  };

  const { data, isError, isFetching } = useQuery(
    orpc.peta.tempat.queryOptions({
      input: {
        ...(pandangan ?? PANDANGAN_KOSONG),
        filter: hanyaTerverifikasi ? { hanyaTerverifikasi } : undefined,
      },
      enabled: pandangan !== null,
      placeholderData: keepPreviousData,
    }),
  );
  const tempat = data?.tempat ?? TANPA_TEMPAT;
  const cluster = data?.cluster ?? TANPA_CLUSTER;

  // Ringkasan disimpan saat dipilih, jadi tetap ada meski pin keluar dari layar.
  const [terpilih, setTerpilih] = useState<PinTempat | null>(null);
  const pilih = (id: string | null) =>
    setTerpilih(id ? (tempat.find((t) => t.id === id) ?? null) : null);

  const sheet = useRef<HTMLElement>(null);
  const [tinggiSheet, setTinggiSheet] = useState(0);
  useEffect(() => {
    const el = sheet.current;
    if (!el) return;
    const pengamat = new ResizeObserver(() => setTinggiSheet(el.offsetHeight));
    pengamat.observe(el);
    return () => pengamat.disconnect();
  }, []);

  const jumlahDiArea = tempat.length + cluster.reduce((n, c) => n + c.jumlah, 0);

  return (
    <main className="bg-background fixed inset-0 overflow-hidden">
      <PetaTempat
        tema={tema}
        tempat={tempat}
        cluster={cluster}
        terpilih={terpilih?.id ?? null}
        ruangBawah={tinggiSheet}
        onPandanganBerubah={setPandangan}
        onTengahBerubah={setTengah}
        onPilih={pilih}
      />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="pointer-events-auto -mx-4 flex [scrollbar-width:none] gap-1.5 overflow-x-auto px-4 pb-1">
          {FILTER.map((f) => {
            const aktif = filter.has(f.id);
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={aktif}
                onClick={() => ubahFilter(f.id, !aktif)}
                className={cn(
                  "shadow-soft inline-flex h-9 shrink-0 items-center gap-1 rounded-full border px-3.5 text-[13px] font-semibold whitespace-nowrap transition-colors [&>svg]:size-3.5",
                  aktif
                    ? "bg-primary text-primary-foreground border-transparent"
                    : "bg-card text-foreground border-border",
                )}
              >
                {"icon" in f ? f.icon : null}
                {f.label}
              </button>
            );
          })}
        </div>
        {isError ? (
          <p className="bg-card text-destructive shadow-soft pointer-events-auto mt-2 w-fit rounded-full px-3 py-1.5 text-xs font-semibold">
            Gagal memuat Tempat
          </p>
        ) : null}
      </div>

      <section
        ref={sheet}
        aria-label={terpilih ? "Ringkasan Tempat" : "Daftar di area ini"}
        className="bg-background absolute inset-x-0 bottom-0 z-20 mx-auto max-w-lg rounded-t-[26px] pb-24 shadow-[0_-6px_20px_rgb(0_0_0/0.12)]"
      >
        <div aria-hidden className="bg-border mx-auto mt-2 mb-1 h-1 w-10 rounded-full" />
        {terpilih ? (
          <RingkasanTempat tempat={terpilih} onTutup={() => setTerpilih(null)} />
        ) : (
          <div className="pt-1.5">
            <div className="flex items-baseline justify-between px-4">
              <h2 className="text-[15px] font-extrabold tracking-tight">Kajian hari ini</h2>
              <span className="text-muted-foreground text-xs font-semibold">
                {isFetching && !data ? "Memuat…" : `${jumlahDiArea} Tempat di area ini`}
              </span>
            </div>
            <p className="text-muted-foreground px-4 pt-1 text-sm">Jadwal kajian segera hadir.</p>
            {tempat.length ? (
              <ul className="flex [scrollbar-width:none] gap-2.5 overflow-x-auto px-4 pt-3 pb-1">
                {tempat.slice(0, 12).map((t) => (
                  <li key={t.id} className="shrink-0">
                    <button
                      type="button"
                      onClick={() => setTerpilih(t)}
                      className={cn(
                        "bg-card shadow-soft grid w-52 gap-1 rounded-xl border p-3 text-left",
                        t.status === "usulan" && "border-dashed bg-transparent shadow-none",
                      )}
                    >
                      <span className="text-primary-ink text-xs font-bold">{JENIS[t.jenis]}</span>
                      <span className="truncate text-sm font-extrabold">{t.nama}</span>
                      <StatusBadge status={t.status} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <UsulkanTempat tengah={tengah} zoom={pandangan?.zoom ?? null} />
          </div>
        )}
      </section>
    </main>
  );
}

/** Ajakan mengusulkan Tempat baru, mulai dari tengah peta yang sedang dilihat. */
function UsulkanTempat({
  tengah,
  zoom,
}: {
  tengah: { lng: number; lat: number } | null;
  zoom: number | null;
}) {
  return (
    <div className="flex items-center justify-between gap-2 px-4 pt-3">
      <p className="text-muted-foreground text-[13px]">Tempat kajian belum ada di peta?</p>
      <Link
        to="/tempat/usulkan"
        search={tengah && zoom !== null ? { ...tengah, zoom: Math.round(zoom) } : {}}
        className={buttonVariants({ variant: "soft", size: "sm" })}
      >
        <MapPinPlus />
        Usulkan Tempat
      </Link>
    </div>
  );
}

function StatusBadge({ status }: { status: "usulan" | "terverifikasi" }) {
  return status === "terverifikasi" ? (
    <Badge variant="terverifikasi">
      <BadgeCheck />
      Terverifikasi
    </Badge>
  ) : (
    <Badge variant="usulan">Belum terverifikasi</Badge>
  );
}

function RingkasanTempat({ tempat, onTutup }: { tempat: PinTempat; onTutup: () => void }) {
  const rute = linkRute(tempat.lokasi).googleMaps;
  return (
    <div className="px-4 pt-1.5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge>{JENIS[tempat.jenis]}</Badge>
          <StatusBadge status={tempat.status} />
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Tutup" onClick={onTutup}>
          <X />
        </Button>
      </div>
      <h2 className="mt-1.5 text-lg leading-snug font-extrabold tracking-tight">{tempat.nama}</h2>
      {tempat.alamat ? (
        <p className="text-muted-foreground mt-1 flex gap-1 text-sm">
          <MapPin className="mt-0.5 size-4 shrink-0" />
          {tempat.alamat}
        </p>
      ) : null}
      <div className="mt-3 flex gap-2">
        <Link
          to="/tempat/$id"
          params={{ id: tempat.id }}
          className={buttonVariants({ variant: "default", size: "sm" })}
        >
          Lihat jadwal
          <ChevronRight />
        </Link>
        <a
          href={rute}
          target="_blank"
          rel="noreferrer"
          className={buttonVariants({ variant: "soft", size: "sm" })}
        >
          <Navigation />
          Rute
        </a>
      </div>
    </div>
  );
}
