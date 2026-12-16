import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  formatJam,
  jadwalSholat,
  instanKeJamLokal,
  namaHari,
  namaKelompokWaktu,
  susunKajianku,
  tambahHari,
  tanggalLokal,
  type Hari,
  type KelompokWaktu,
  type NamaSholat,
  type ZonaWaktu,
} from "@workspace/jadwal";
import { Badge } from "@workspace/ui/components/badge";
import { Button, buttonVariants } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { Check, ChevronLeft, ChevronRight, CloudOff, MapPin } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { AvatarPemateri } from "@/components/avatar-pemateri";
import { Ornamen } from "@/components/ornamen";
import { KartuSesi } from "@/components/tempat/kartu-sesi";
import { TombolIkuti } from "@/components/tombol-ikuti";
import { masukDenganGoogle } from "@/lib/auth-client";
import { pekanTersimpan } from "@/lib/offline";
import { simpanKajianku, type DataOfflineKajianku } from "@/lib/offline-store";
import { orpc, type Outputs } from "@/lib/orpc";
import { formatTanggalPendek, namaPemateri } from "@/lib/tempat";
import { useKajiankuOffline } from "@/lib/use-kajianku-offline";
import { useZonaPengunjung } from "@/lib/use-lokasi";

type Kajianku = Outputs["kajianku"]["pekan"];
type HariKajianku = Kajianku["hari"][number];
type KelompokKajianku = HariKajianku["kelompok"][number];
type SesiKajianku = KelompokKajianku["sesi"][number];

const kajiankuPekan = (tanggal?: string) =>
  orpc.kajianku.pekan.queryOptions({ input: tanggal ? { tanggal } : {} });

export const Route = createFileRoute("/kajianku")({
  loader: async ({ context }) => {
    const saya = await context.queryClient
      .ensureQueryData(orpc.profil.saya.queryOptions())
      .catch(() => null);
    if (!saya) return;
    await Promise.all([
      context.queryClient.prefetchQuery(kajiankuPekan()),
      context.queryClient.prefetchQuery(orpc.ikuti.daftar.queryOptions()),
    ]);
  },
  head: () => ({ meta: [{ title: "Kajianku · Masjid Connect" }] }),
  component: HalamanKajianku,
});

function HalamanKajianku() {
  const { view, stored, setStored } = useKajiankuOffline();
  switch (view) {
    case "loading":
      return null;
    case "signedOut":
      return <BelumMasuk />;
    case "online":
      return <Timeline stored={stored} onSimpan={setStored} />;
    case "offline":
      return <Timeline offline stored={stored} />;
  }
}

const HARI_SINGKAT: Record<Hari, string> = {
  monday: "Sen",
  tuesday: "Sel",
  wednesday: "Rab",
  thursday: "Kam",
  friday: "Jum",
  saturday: "Sab",
  sunday: "Ahd",
};

/**
 * Online: live `kajianku.pekan`, and the four-pekan `kajianku.offline` data is stored for
 * later. Offline (or when the live request keeps failing): the pekan is rebuilt from the
 * stored data with the same `susunKajianku` the server uses, and marked as offline.
 */
function Timeline({
  offline = false,
  stored,
  onSimpan,
}: {
  offline?: boolean;
  stored: DataOfflineKajianku | null;
  onSimpan?: (data: DataOfflineKajianku) => void;
}) {
  const [tanggal, setTanggal] = useState<string>();
  const pekan = useQuery({
    ...kajiankuPekan(tanggal),
    placeholderData: keepPreviousData,
    enabled: !offline,
  });
  const { data: diikutiOnline } = useQuery({
    ...orpc.ikuti.daftar.queryOptions(),
    enabled: !offline,
  });
  useSimpanOffline(!offline, onSimpan);
  const [pilihan, setPilihan] = useState<string>();
  const menit = Math.floor(useSekarang(undefined) / 60_000);

  const gagal = pekan.failureCount > 0 || pekan.fetchStatus === "paused";
  const dariSimpanan = stored && (offline || gagal) ? stored : null;
  const tersusun = useMemo(() => {
    // Device clock (ticks each minute); 0 only before the first tick after mount.
    if (!dariSimpanan || !menit) return null;
    const sekarang = new Date(menit * 60_000);
    const pilih = tanggal ?? tanggalLokal(sekarang, "WIB");
    return {
      ada: pekanTersimpan(dariSimpanan.rentang, pilih),
      data: susunKajianku(dariSimpanan, { sekarang, tanggal }),
    };
  }, [dariSimpanan, tanggal, menit]);

  const data = tersusun?.data ?? pekan.data;
  const sekarang = useSekarang(data?.sekarang);
  if (!data) return null;
  const diikuti = dariSimpanan
    ? { pemateri: dariSimpanan.pemateriDiikuti, tempat: dariSimpanan.tempatDiikuti }
    : diikutiOnline;
  const pekanIni = !tanggal;
  const hari =
    data.hari.find((h) => h.tanggal === pilihan) ??
    data.hari.find((h) => h.tanggal === data.hariIni) ??
    data.hari[0]!;
  const kosong = diikuti && !diikuti.pemateri.length && !diikuti.tempat.length;
  const awal = data.hari[0]!.tanggal;
  const pindahPekan = (n: number) => {
    const baru = tambahHari(awal, n * 7);
    setTanggal(baru);
    setPilihan(baru);
  };

  return (
    <main className="mx-auto max-w-lg">
      <header className="bg-background text-foreground sticky top-0 z-10 overflow-hidden px-4 pt-6 pb-3">
        <Ornamen className="text-primary" />
        <div className="relative flex items-end justify-between gap-2">
          <div>
            <p className="text-muted-foreground text-xs font-semibold">
              Kajianku · {formatTanggalPendek(awal)} – {formatTanggalPendek(data.hari[6]!.tanggal)}
            </p>
            <h1 className="text-2xl font-extrabold tracking-tight">
              {pekanIni ? "Kajian pekan ini" : "Kajian sepekan"}
            </h1>
          </div>
          <div className="flex gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Pekan sebelumnya"
              onClick={() => pindahPekan(-1)}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Pekan berikutnya"
              onClick={() => pindahPekan(1)}
            >
              <ChevronRight />
            </Button>
          </div>
        </div>
        {dariSimpanan ? <PenandaOffline dibuatPada={dariSimpanan.dibuatPada} /> : null}
        <div role="tablist" aria-label="Hari" className="relative mt-3 grid grid-cols-7 gap-1">
          {data.hari.map((h) => {
            const aktif = h.tanggal === hari.tanggal;
            const adaSesi = h.kelompok.length > 0;
            return (
              <button
                key={h.tanggal}
                type="button"
                role="tab"
                aria-selected={aktif}
                aria-label={`${namaHari(h.hari)} ${formatTanggalPendek(h.tanggal)}`}
                onClick={() => setPilihan(h.tanggal)}
                className={cn(
                  "text-muted-foreground relative grid justify-items-center gap-0.5 rounded-[14px] py-1.5 text-[10.5px] font-semibold",
                  aktif && "bg-primary text-primary-foreground",
                )}
              >
                {HARI_SINGKAT[h.hari]}
                <b
                  className={cn("text-foreground text-[15px]", aktif && "text-primary-foreground")}
                >
                  {Number(h.tanggal.slice(8))}
                </b>
                {h.tanggal === data.hariIni ? <span className="sr-only">(hari ini)</span> : null}
                {adaSesi && !aktif ? (
                  <span aria-hidden className="bg-primary absolute bottom-1 size-1 rounded-full" />
                ) : null}
              </button>
            );
          })}
        </div>
      </header>

      <div role="tabpanel" className="pt-1.5">
        {tersusun && !tersusun.ada ? (
          <p className="text-muted-foreground bg-card mx-4 rounded-xl border px-3 py-4 text-center text-sm">
            Pekan ini belum tersimpan untuk dibuka offline.
          </p>
        ) : kosong ? (
          <BelumMengikuti />
        ) : hari.kelompok.length ? (
          <HariTimeline
            hari={hari}
            hariIni={data.hariIni}
            sekarang={sekarang}
            offline={!!dariSimpanan}
          />
        ) : (
          <p className="text-muted-foreground bg-card mx-4 rounded-xl border px-3 py-4 text-center text-sm">
            Tidak ada kajian yang kamu ikuti di hari {namaHari(hari.hari)}.
          </p>
        )}
      </div>

      {diikutiOnline && !dariSimpanan && !kosong ? <DaftarDiikuti diikuti={diikutiOnline} /> : null}
    </main>
  );
}

const SHOLAT_KELOMPOK: Record<KelompokWaktu, NamaSholat | null> = {
  subuh: "fajr",
  pagi_siang: null,
  ashar: "asr",
  maghrib: "maghrib",
  isya: "isha",
};

const mulai = (s: SesiKajianku) => Date.parse(s.sesi.mulai);

function HariTimeline({
  hari,
  hariIni,
  sekarang,
  offline,
}: {
  hari: HariKajianku;
  hariIni: string;
  sekarang: number;
  offline: boolean;
}) {
  const zonaPengunjung = useZonaPengunjung();
  // Kelompok berikutnya: yang pertama punya Sesi belum dimulai, hanya untuk hari ini.
  const berikutnya =
    hari.tanggal === hariIni
      ? hari.kelompok.find((k) => k.sesi.some((s) => mulai(s) > sekarang))
      : undefined;

  return (
    <>
      {hari.kelompok.map((k) => {
        const lewat = k.sesi.every((s) => mulai(s) <= sekarang);
        const lanjut = k === berikutnya;
        const sesiBerikut = lanjut ? k.sesi.find((s) => mulai(s) > sekarang) : undefined;
        return (
          <section key={k.waktu} className="mx-4 mb-4" aria-label={namaKelompokWaktu(k.waktu)}>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-[13.5px] font-extrabold">
                <i
                  aria-hidden
                  className={cn("size-2 rounded-full", lewat ? "bg-border" : "bg-primary")}
                />
                {namaKelompokWaktu(k.waktu)}
              </h2>
              {sesiBerikut ? (
                <Badge>{sisaWaktu(mulai(sesiBerikut) - sekarang)}</Badge>
              ) : (
                <JamSholat kelompok={k} tanggal={hari.tanggal} zonaPengunjung={zonaPengunjung} />
              )}
            </div>
            <div
              className={cn(
                "ml-[3px] grid gap-2 border-l-2 pl-3.5",
                lanjut ? "border-primary" : "border-border",
              )}
            >
              {k.sesi.map((s) => (
                <KartuSesi
                  key={`${s.kajian.id}-${s.sesi.tanggal}`}
                  kajian={s.kajian}
                  sesi={s.sesi}
                  zonaTempat={s.tempat.zonaWaktu}
                  zonaPengunjung={zonaPengunjung}
                  tempat={s.tempat}
                  className={cn(lewat && "opacity-75")}
                >
                  {offline ? (
                    s.hadir ? (
                      <Badge variant="outline" className="mt-1">
                        <Check /> Hadir
                      </Badge>
                    ) : null
                  ) : mulai(s) <= sekarang && !s.sesi.libur ? (
                    <TombolHadir sesi={s} />
                  ) : null}
                </KartuSesi>
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}

/** Jam sholat kelompok itu di Tempat Sesi pertamanya (pagi–siang tanpa jam). */
function JamSholat({
  kelompok,
  tanggal,
  zonaPengunjung,
}: {
  kelompok: KelompokKajianku;
  tanggal: string;
  zonaPengunjung: ZonaWaktu | null;
}) {
  const sholat = SHOLAT_KELOMPOK[kelompok.waktu];
  const tempat = kelompok.sesi[0]?.tempat;
  if (!sholat || !tempat) return null;
  const { jam } = jadwalSholat({ ...tempat.lokasi, zonaWaktu: tempat.zonaWaktu }, tanggal)[sholat];
  return (
    <span className="text-muted-foreground text-xs font-bold">
      {formatJam(jam, tempat.zonaWaktu, zonaPengunjung)}
    </span>
  );
}

/** Penanda halus: yang tampil berasal dari data offline yang tersimpan. */
function PenandaOffline({ dibuatPada }: { dibuatPada: string }) {
  const zona = useZonaPengunjung() ?? "WIB";
  const waktu = new Date(dibuatPada);
  return (
    <p className="text-muted-foreground relative mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold">
      <CloudOff aria-hidden className="size-3.5" />
      Offline · data {formatTanggalPendek(tanggalLokal(waktu, zona))},{" "}
      {instanKeJamLokal(waktu, zona)}
    </p>
  );
}

/** Online: fetch the four-pekan offline data and store it for this Pengguna. */
function useSimpanOffline(aktif: boolean, onSimpan?: (data: DataOfflineKajianku) => void) {
  const { data } = useQuery({
    ...orpc.kajianku.offline.queryOptions(),
    enabled: aktif,
    staleTime: 5 * 60_000,
  });
  useEffect(() => {
    if (!data) return;
    simpanKajianku(data).then(
      () => onSimpan?.(data),
      (error: unknown) => console.warn("Data offline Kajianku gagal disimpan", error),
    );
  }, [data, onSimpan]);
}

function TombolHadir({ sesi }: { sesi: SesiKajianku }) {
  const queryClient = useQueryClient();
  const segarkan = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: orpc.kajianku.key() }),
      queryClient.invalidateQueries({ queryKey: orpc.kehadiran.key() }),
    ]);
  const catat = useMutation(orpc.kehadiran.catat.mutationOptions({ onSuccess: segarkan }));
  const batal = useMutation(orpc.kehadiran.batal.mutationOptions({ onSuccess: segarkan }));
  const input = { kajianId: sesi.kajian.id, tanggal: sesi.sesi.tanggal };
  const gagal = catat.error ?? batal.error;

  return (
    <div className="mt-1 grid gap-1">
      <Button
        variant={sesi.hadir ? "default" : "soft"}
        aria-pressed={sesi.hadir}
        disabled={catat.isPending || batal.isPending}
        onClick={() => (sesi.hadir ? batal : catat).mutate(input)}
      >
        <Check />
        {sesi.hadir ? "Hadir" : "Saya hadir"}
      </Button>
      {gagal ? <p className="text-destructive text-xs">{gagal.message}</p> : null}
    </div>
  );
}

function DaftarDiikuti({ diikuti }: { diikuti: Outputs["ikuti"]["daftar"] }) {
  return (
    <section className="mx-4 mt-6 grid gap-2.5">
      <h2 className="text-[15px] font-extrabold tracking-tight">Yang kamu ikuti</h2>
      <ul className="bg-card shadow-soft divide-border divide-y rounded-xl border">
        {diikuti.tempat.map((t) => (
          <li key={t.id} className="flex items-center gap-2.5 px-3 py-2.5">
            <span className="bg-primary-soft text-primary-ink grid size-8 shrink-0 place-items-center rounded-full">
              <MapPin className="size-4" />
            </span>
            <Link
              to="/tempat/$id"
              params={{ id: t.id }}
              className="min-w-0 flex-1 truncate text-sm font-bold hover:underline"
            >
              {t.nama}
            </Link>
            <TombolIkuti jenis="tempat" id={t.id} size="sm" />
          </li>
        ))}
        {diikuti.pemateri.map((p) => (
          <li key={p.id} className="flex items-center gap-2.5 px-3 py-2.5">
            <AvatarPemateri gender={p.gender} className="size-8" />
            <span className="min-w-0 flex-1 truncate text-sm font-bold">{namaPemateri(p)}</span>
            <TombolIkuti jenis="pemateri" id={p.id} size="sm" />
          </li>
        ))}
      </ul>
    </section>
  );
}

function BelumMengikuti() {
  return (
    <div className="bg-card text-primary relative mx-4 mt-4 grid justify-items-center gap-2 overflow-hidden rounded-xl border px-5 py-10 text-center">
      <Ornamen />
      <p className="text-foreground relative font-extrabold">Belum ada yang kamu ikuti</p>
      <p className="text-muted-foreground relative text-sm">
        Ikuti Pemateri atau Tempat, Sesi-nya muncul di sini.
      </p>
      <Link to="/peta" className={buttonVariants({ className: "relative mt-2" })}>
        Cari di Peta
      </Link>
    </div>
  );
}

function BelumMasuk() {
  const [sedang, setSedang] = useState(false);
  return (
    <main className="mx-auto max-w-lg px-4 pt-6">
      <h1 className="text-2xl font-extrabold tracking-tight">Kajianku</h1>
      <div className="bg-card text-primary relative mt-5 grid justify-items-center gap-2 overflow-hidden rounded-xl border px-5 py-10 text-center">
        <Ornamen />
        <p className="text-foreground relative font-extrabold">
          Masuk untuk melihat kajian yang kamu ikuti
        </p>
        <p className="text-muted-foreground relative text-sm">
          Ikuti Pemateri atau Tempat, lalu catat Kehadiranmu.
        </p>
        <Button
          className="relative mt-2"
          disabled={sedang}
          onClick={() => {
            setSedang(true);
            void masukDenganGoogle().finally(() => setSedang(false));
          }}
        >
          Masuk dengan Google
        </Button>
      </div>
    </main>
  );
}

/** "45 menit lagi", "2 jam lagi". */
function sisaWaktu(ms: number): string {
  const menit = Math.max(1, Math.round(ms / 60_000));
  return menit < 60 ? `${menit} menit lagi` : `${Math.round(menit / 60)} jam lagi`;
}

/**
 * Waktu sekarang (ms) untuk menentukan Sesi yang sudah dimulai. Awalnya jam server
 * (agar SSR dan hidrasi sama), lalu jam perangkat, diperbarui tiap menit.
 */
function useSekarang(awal: string | undefined): number {
  const [sekarang, setSekarang] = useState<number | null>(null);
  useEffect(() => {
    const id = setInterval(() => setSekarang(Date.now()), 60_000);
    const pertama = setTimeout(() => setSekarang(Date.now()), 0);
    return () => {
      clearInterval(id);
      clearTimeout(pertama);
    };
  }, []);
  return sekarang ?? (awal ? Date.parse(awal) : 0);
}
