import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Badge } from "@workspace/ui/components/badge";
import { Button, buttonVariants } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { BadgeCheck, ChevronRight, MapPin, MapPinPlus, Navigation, Radio, X } from "lucide-react";
import type * as React from "react";
import { useEffect, useRef, useState } from "react";

import { KartuSesiArea } from "@/components/peta/kartu-sesi-area";
import { KotakCariLokasi } from "@/components/peta/kotak-cari-lokasi";
import { PetaTempat, type Pandangan } from "@/components/peta/peta-tempat";
import { pilihanPeta, type IsiRingkasan } from "@/lib/cari-di-peta";
import type { HasilCariLokasi, HasilTempatCari } from "@/lib/cari-lokasi";
import { filterDariChip, type Chip } from "@/lib/filter-chip";
import { useHanyaTerverifikasi } from "@/lib/hanya-terverifikasi";
import { orpc } from "@/lib/orpc";
import type { Outputs } from "@/lib/orpc";
import { PANDANGAN_AWAL } from "@/lib/peta/config";
import type { FokusPeta } from "@/lib/peta/fokus";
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

// Chip menyaring Kajian (pin menonjol dan daftar di sheet); "Terverifikasi" juga
// menyembunyikan Tempat Usulan.
const FILTER: { id: Chip; label: string; icon?: React.ReactNode }[] = [
  { id: "terverifikasi", label: "Terverifikasi", icon: <BadgeCheck /> },
  { id: "hari-ini", label: "Hari ini" },
  { id: "muslimah", label: "Khusus muslimah" },
  { id: "malam", label: "Malam" },
  { id: "live", label: "Live", icon: <Radio /> },
];

type PinTempat = Outputs["peta"]["tempat"]["tempat"][number];
const TANPA_TEMPAT: PinTempat[] = [];
const TANPA_CLUSTER: Outputs["peta"]["tempat"]["cluster"] = [];

/** Tengah pencarian sebelum peta selesai dimuat. */
const TENGAH_AWAL = { lng: PANDANGAN_AWAL.center[0], lat: PANDANGAN_AWAL.center[1] };

const PANDANGAN_KOSONG: Pandangan = {
  batas: { barat: 0, selatan: 0, timur: 1, utara: 1 },
  zoom: 0,
};

function Peta() {
  const tema = useTema();
  const [pandangan, setPandangan] = useState<Pandangan | null>(null);
  // Titik tengah yang terlihat (di atas sheet), titik awal pin "Usulkan Tempat".
  const [tengah, setTengah] = useState<{ lng: number; lat: number } | null>(null);
  const [filterLain, setFilter] = useState<Set<Chip>>(() => new Set(["hari-ini"]));
  const [hanyaTerverifikasi, setHanyaTerverifikasi] = useHanyaTerverifikasi();
  const filter = new Set(filterLain);
  if (hanyaTerverifikasi) filter.add("terverifikasi");
  const chip = filterDariChip(filter);
  const ubahFilter = (id: Chip, aktif: boolean) => {
    if (id === "terverifikasi") return setHanyaTerverifikasi(aktif);
    setFilter((lama) => {
      const baru = new Set(lama);
      if (aktif) baru.add(id);
      else baru.delete(id);
      return baru;
    });
  };

  const { data, isError } = useQuery(
    orpc.peta.tempat.queryOptions({
      input: {
        ...(pandangan ?? PANDANGAN_KOSONG),
        filter:
          chip.filter || chip.hariIni
            ? { ...chip.filter, ...(chip.hariIni ? { hariIni: true } : {}) }
            : undefined,
      },
      enabled: pandangan !== null,
      placeholderData: keepPreviousData,
    }),
  );
  const area = useQuery(
    orpc.sesi.diArea.queryOptions({
      input: {
        batas: (pandangan ?? PANDANGAN_KOSONG).batas,
        hariIni: chip.hariIni,
        filter: chip.filter,
      },
      enabled: pandangan !== null,
      placeholderData: keepPreviousData,
    }),
  );
  const tempat = data?.tempat ?? TANPA_TEMPAT;
  const cluster = data?.cluster ?? TANPA_CLUSTER;

  // Ringkasan disimpan saat dipilih, jadi tetap ada meski pin keluar dari layar.
  const [terpilih, setTerpilih] = useState<IsiRingkasan | null>(null);
  const pilih = (id: string | null) =>
    setTerpilih(id ? (tempat.find((t) => t.id === id) ?? null) : null);

  // Hasil pencarian: Tempat dibuka seperti pin yang diketuk (walau pin-nya belum dimuat),
  // alamat hanya menggerakkan peta. Chip filter tidak disentuh.
  const [fokus, setFokus] = useState<FokusPeta | null>(null);
  const pilihHasil = (hasil: HasilCariLokasi) => {
    const pilihan = pilihanPeta(hasil);
    setFokus(pilihan.fokus);
    setTerpilih(pilihan.ringkasan);
  };

  const sheet = useRef<HTMLElement>(null);
  const [tinggiSheet, setTinggiSheet] = useState(0);
  useEffect(() => {
    const el = sheet.current;
    if (!el) return;
    const pengamat = new ResizeObserver(() => setTinggiSheet(el.offsetHeight));
    pengamat.observe(el);
    return () => pengamat.disconnect();
  }, []);

  return (
    <main className="bg-background fixed inset-0 overflow-hidden">
      <PetaTempat
        tema={tema}
        tempat={tempat}
        cluster={cluster}
        terpilih={terpilih?.id ?? null}
        ruangBawah={tinggiSheet}
        fokus={fokus}
        onPandanganBerubah={setPandangan}
        onTengahBerubah={setTengah}
        onPilih={pilih}
      />

      {/* Di atas sheet (z-20), supaya daftar hasil yang panjang tidak tertutup sheet. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-30 px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <KotakCariLokasi
          tengah={tengah ?? TENGAH_AWAL}
          onPilih={pilihHasil}
          labelTempat={labelStatus}
          className="pointer-events-auto mb-2 sm:max-w-md"
        />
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
              <h2 className="text-[15px] font-extrabold tracking-tight">
                {area.data
                  ? `${area.data.jumlah} kajian ${chip.hariIni ? "hari ini" : "7 hari ke depan"}`
                  : chip.hariIni
                    ? "Kajian hari ini"
                    : "Kajian 7 hari ke depan"}
              </h2>
              <span className="text-muted-foreground text-xs font-semibold">
                {area.isPending ? "Memuat…" : "di area ini"}
              </span>
            </div>
            {area.isError ? (
              <p className="text-destructive px-4 pt-1 text-sm">Gagal memuat kajian di area ini.</p>
            ) : area.data && !area.data.sesi.length ? (
              <p className="text-muted-foreground px-4 pt-1 text-sm">
                Belum ada kajian yang cocok di area ini. Geser atau perkecil peta.
              </p>
            ) : null}
            {area.data?.sesi.length ? (
              <ul className="flex [scrollbar-width:none] gap-2.5 overflow-x-auto px-4 pt-3 pb-1">
                {area.data.sesi.map((s) => (
                  <li key={`${s.kajian.id}:${s.sesi.tanggal}`} className="flex shrink-0">
                    <KartuSesiArea item={s} tampilkanTanggal={!chip.hariIni} />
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

/** Label hasil Tempat di kotak pencarian Peta: status, bukan "Sudah ada di peta". */
function labelStatus(tempat: HasilTempatCari) {
  return <StatusBadge status={tempat.status} />;
}

function RingkasanTempat({ tempat, onTutup }: { tempat: IsiRingkasan; onTutup: () => void }) {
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
