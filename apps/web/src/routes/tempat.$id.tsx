import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound, useCanGoBack, useRouter } from "@tanstack/react-router";
import { FACILITY_LABEL, PLACE_KIND_LABEL, PRAYER_LABEL } from "@workspace/db/label";
import { namaHari, type Hari } from "@workspace/jadwal";
import { Badge } from "@workspace/ui/components/badge";
import { buttonVariants } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import {
  BadgeCheck,
  Bike,
  Car,
  ChevronLeft,
  Droplets,
  MapPin,
  Navigation,
  PencilLine,
  Plus,
  Snowflake,
  UsersRound,
} from "lucide-react";
import { useState } from "react";

import { AvatarPemateri } from "@/components/avatar-pemateri";
import { AksiSesi } from "@/components/bagikan/aksi-sesi";
import { TombolBagikan } from "@/components/bagikan/tombol-bagikan";
import {
  TombolKonfirmasi,
  useRingkasanKonfirmasi,
} from "@/components/konfirmasi/tombol-konfirmasi";
import { PerubahanSesi } from "@/components/perubahan/perubahan-sesi";
import { BagianFoto, galeriTempat, HeroTempat } from "@/components/tempat/foto-tempat";
import { KartuSesi } from "@/components/tempat/kartu-sesi";
import { TombolIkuti } from "@/components/tombol-ikuti";
import { CatatanUsulanEdit, useUsulanEdit } from "@/components/usulan-edit/catatan-usulan-edit";
import { metaOg, urlHalaman } from "@/lib/bagikan";
import { orpc } from "@/lib/orpc";
import { formatJarak, jarakMeter, linkRute, namaPemateri, type DetailTempat } from "@/lib/tempat";
import { useLokasiPengunjung, useZonaPengunjung } from "@/lib/use-lokasi";

const detailTempat = (id: string) => orpc.tempat.detail.queryOptions({ input: { id } });
const ogTempat = (id: string) => orpc.bagikan.tempat.queryOptions({ input: { id } });

export const Route = createFileRoute("/tempat/$id")({
  loader: async ({ context, params }) => {
    try {
      const [tempat, bagikan] = await Promise.all([
        context.queryClient.ensureQueryData(detailTempat(params.id)),
        // Tanpa meta Open Graph halaman tetap jalan.
        context.queryClient.ensureQueryData(ogTempat(params.id)).catch(() => null),
        context.queryClient.prefetchQuery(
          orpc.usulanEdit.daftar.queryOptions({ input: { tempatId: params.id } }),
        ),
        // Hero memakai foto pertama; tanpa foto, ilustrasi yang tampil.
        context.queryClient.ensureQueryData(galeriTempat(params.id)).catch(() => null),
      ]);
      return { nama: tempat.nama, og: bagikan?.og ?? null };
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "NOT_FOUND" || code === "BAD_REQUEST") throw notFound();
      throw e;
    }
  },
  head: ({ loaderData, params }) => ({
    meta: loaderData?.og
      ? metaOg("tempat", params.id, loaderData.og)
      : [{ title: loaderData ? `${loaderData.nama} · Masjid Connect` : "Masjid Connect" }],
  }),
  component: HalamanTempat,
  notFoundComponent: () => (
    <main className="mx-auto max-w-lg px-4 pt-16">
      <TombolKembali className="mb-4" />
      <h1 className="text-2xl font-extrabold">Tempat tidak ditemukan</h1>
    </main>
  ),
});

const IKON_FASILITAS = {
  motorcycle_parking: Bike,
  car_parking: Car,
  womens_area: UsersRound,
  air_conditioning: Snowflake,
  ablution_area: Droplets,
} as const;

function HalamanTempat() {
  const { id } = Route.useParams();
  const { data: tempat } = useQuery(detailTempat(id));
  if (!tempat) return null;
  return <IsiTempat tempat={tempat} />;
}

function IsiTempat({ tempat }: { tempat: DetailTempat }) {
  const zonaPengunjung = useZonaPengunjung();
  const lokasiPengunjung = useLokasiPengunjung();
  const usulan = tempat.status !== "verified";
  const rute = linkRute(tempat.lokasi);

  const hariIniDiPekan = tempat.pekan.find((p) => p.tanggal === tempat.hariIni);
  const [hari, setHari] = useState<Hari>(hariIniDiPekan?.hari ?? "monday");
  const tanggalTerpilih = tempat.pekan.find((p) => p.hari === hari)!.tanggal;

  const sesiHari = tempat.kajian
    .flatMap((kajian) =>
      kajian.sesi.filter((s) => s.tanggal === tanggalTerpilih).map((sesi) => ({ kajian, sesi })),
    )
    .toSorted((a, b) => a.sesi.mulai.localeCompare(b.sesi.mulai));
  const konfirmasi = useRingkasanKonfirmasi(
    "lecture",
    tempat.kajian.filter((k) => k.status === "proposed").map((k) => k.id),
  );
  const usulanEdit = useUsulanEdit({ tempatId: tempat.id });
  const usulanEditKajian = (id: string) =>
    usulanEdit.filter((u) => u.target.jenis === "kajian" && u.target.id === id);
  const adaSesi = new Set(tempat.kajian.flatMap((k) => k.sesi.map((s) => s.tanggal)));

  const keterangan = [
    tempat.alamat,
    lokasiPengunjung ? formatJarak(jarakMeter(lokasiPengunjung, tempat.lokasi)) : null,
    `${tempat.jumlahPengikut.toLocaleString("id-ID")} mengikuti`,
  ].filter(Boolean);

  return (
    <main className="mx-auto max-w-lg">
      <div className="relative h-52 overflow-hidden">
        <HeroTempat tempat={tempat} />
        <TombolKembali className="absolute top-[max(0.75rem,env(safe-area-inset-top))] left-3.5" />
      </div>

      <div className="bg-background relative -mt-4 rounded-t-3xl px-4 pt-4 pb-6">
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <Badge>{PLACE_KIND_LABEL[tempat.jenis]}</Badge>
          {usulan ? (
            <Badge variant="usulan">Belum terverifikasi</Badge>
          ) : (
            <Badge variant="terverifikasi">
              <BadgeCheck />
              Terverifikasi
            </Badge>
          )}
        </div>
        <h1
          className={cn(
            "text-[22px] leading-tight font-extrabold tracking-tight",
            usulan && "text-muted-foreground",
          )}
        >
          {tempat.nama}
        </h1>
        {keterangan.length ? (
          <p className="text-muted-foreground mt-1 flex gap-1 text-[13px]">
            <MapPin className="mt-0.5 size-3.5 shrink-0" />
            {keterangan.join(" · ")}
          </p>
        ) : null}
        {usulan ? <KonfirmasiTempat id={tempat.id} /> : null}
        <CatatanUsulanEdit
          daftar={usulanEdit.filter((u) => u.target.jenis === "tempat")}
          className="mt-3"
        />

        <div className="mt-3.5 grid grid-cols-2 gap-2">
          <TombolIkuti jenis="tempat" id={tempat.id} />
          <TombolBagikan
            variant="soft"
            isi={() => ({
              judul: tempat.nama,
              teks: [`*${tempat.nama}*`, tempat.alamat, "Jadwal kajian dan sholat:"]
                .filter(Boolean)
                .join("\n"),
              url: urlHalaman(`/tempat/${tempat.id}`),
            })}
          />
          <a
            href={rute.googleMaps}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: "soft" })}
          >
            <Navigation />
            Rute
          </a>
          <a
            href={rute.waze}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: "secondary" })}
          >
            <Navigation />
            Waze
          </a>
        </div>

        <JadwalSholat tempat={tempat} />

        <div className="mt-5 flex items-baseline justify-between">
          <h2 className="text-[15px] font-extrabold tracking-tight">Jadwal kajian</h2>
          <span className="text-muted-foreground text-xs font-semibold">
            Jam {tempat.zonaWaktu}
          </span>
        </div>
        <div
          role="tablist"
          aria-label="Hari"
          className="-mx-4 my-2.5 flex [scrollbar-width:none] gap-1.5 overflow-x-auto px-4"
        >
          {tempat.pekan.map((p) => {
            const aktif = p.hari === hari;
            return (
              <button
                key={p.hari}
                type="button"
                role="tab"
                aria-selected={aktif}
                onClick={() => setHari(p.hari)}
                className={cn(
                  "relative shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold whitespace-nowrap",
                  aktif
                    ? "bg-foreground text-background border-transparent"
                    : "bg-card border-border",
                )}
              >
                {namaHari(p.hari)}
                {p.tanggal === tempat.hariIni ? <span className="sr-only"> (hari ini)</span> : null}
                {adaSesi.has(p.tanggal) && !aktif ? (
                  <span
                    aria-hidden
                    className="bg-primary absolute top-1 right-1.5 size-1.5 rounded-full"
                  />
                ) : null}
              </button>
            );
          })}
        </div>
        <div role="tabpanel" className="grid gap-2">
          {sesiHari.length ? (
            sesiHari.map(({ kajian, sesi }) => {
              const ringkasan =
                kajian.status === "proposed" ? konfirmasi.get(kajian.id) : undefined;
              return (
                <KartuSesi
                  key={`${kajian.id}-${sesi.tanggal}`}
                  kajian={kajian}
                  sesi={sesi}
                  zonaTempat={tempat.zonaWaktu}
                  zonaPengunjung={zonaPengunjung}
                >
                  <AksiSesi kajian={kajian} sesi={sesi} tempat={tempat} hariIni={tempat.hariIni} />
                  {ringkasan ? (
                    <TombolKonfirmasi jenis="lecture" ringkasan={ringkasan} className="mt-1" />
                  ) : null}
                  <PerubahanSesi kajianId={kajian.id} sesi={sesi} hariIni={tempat.hariIni} />
                  <CatatanUsulanEdit daftar={usulanEditKajian(kajian.id)} className="mt-1" />
                </KartuSesi>
              );
            })
          ) : (
            <p className="text-muted-foreground bg-card rounded-xl border px-3 py-4 text-center text-sm">
              Belum ada kajian di hari {namaHari(hari)}.
            </p>
          )}
        </div>
        <Link
          to="/tempat/$id/usulkan"
          params={{ id: tempat.id }}
          className={buttonVariants({ variant: "soft", className: "mt-2.5 w-full" })}
        >
          <Plus />
          Usulkan kajian
        </Link>

        {tempat.pemateri.length ? (
          <section className="mt-5">
            <h2 className="mb-2.5 text-[15px] font-extrabold tracking-tight">Pemateri di sini</h2>
            <ul className="-mx-4 flex [scrollbar-width:none] gap-3.5 overflow-x-auto px-4">
              {tempat.pemateri.map((p) => (
                <li
                  key={p.id}
                  className="grid w-[72px] shrink-0 justify-items-center gap-1.5 text-center text-[11px] leading-tight font-semibold"
                >
                  <Link
                    to="/pemateri/$id"
                    params={{ id: p.id }}
                    className="grid justify-items-center gap-1.5"
                  >
                    <AvatarPemateri gender={p.gender} className="size-14" />
                    {namaPemateri(p)}
                  </Link>
                  <TombolIkuti jenis="pemateri" id={p.id} size="sm" />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <BagianFoto tempat={tempat} />

        {tempat.fasilitas.length ? (
          <section className="mt-5">
            <h2 className="mb-2.5 text-[15px] font-extrabold tracking-tight">Fasilitas</h2>
            <ul className="flex flex-wrap gap-1.5">
              {tempat.fasilitas.map((f) => {
                const Ikon = IKON_FASILITAS[f];
                return (
                  <li key={f}>
                    <Badge variant="outline" className="py-1">
                      <Ikon />
                      {FACILITY_LABEL[f]}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {usulan ? null : (
          <Link
            to="/tempat/$id/edit"
            params={{ id: tempat.id }}
            className={buttonVariants({ variant: "ghost", className: "mt-4 w-full" })}
          >
            <PencilLine />
            {tempat.fasilitas.length ? "Koreksi data Tempat" : "Koreksi data atau isi fasilitas"}
          </Link>
        )}
      </div>
    </main>
  );
}

/** Usulan Tempat: jamaah yang tahu tempatnya bisa membenarkan atau menolaknya. */
function KonfirmasiTempat({ id }: { id: string }) {
  const ringkasan = useRingkasanKonfirmasi("place", [id]).get(id);
  if (!ringkasan) return null;
  return <TombolKonfirmasi jenis="place" ringkasan={ringkasan} className="mt-3 border-t-0 pt-0" />;
}

function JadwalSholat({ tempat }: { tempat: DetailTempat }) {
  const { hariIni, berikutnya } = tempat.sholat;
  return (
    <section aria-label={`Jadwal sholat hari ini (${tempat.zonaWaktu})`} className="mt-3.5">
      <ol className="bg-card shadow-soft grid grid-cols-5 gap-1 rounded-xl border p-1.5">
        {hariIni.map((s) => {
          const lanjut = s.sholat === berikutnya.sholat;
          return (
            <li
              key={s.sholat}
              aria-current={lanjut ? "time" : undefined}
              className={cn(
                "text-muted-foreground grid rounded-xl py-1.5 text-center text-[11px] font-semibold",
                lanjut && "bg-primary text-primary-foreground",
              )}
            >
              {PRAYER_LABEL[s.sholat]}
              <b className={cn("text-foreground text-[13px]", lanjut && "text-primary-foreground")}>
                {s.jam}
              </b>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function TombolKembali({ className }: { className?: string }) {
  const router = useRouter();
  const bisaKembali = useCanGoBack();
  const kelas = cn(
    "bg-card text-foreground shadow-soft grid size-9 place-items-center rounded-full",
    className,
  );
  return bisaKembali ? (
    <button
      type="button"
      aria-label="Kembali"
      className={kelas}
      onClick={() => router.history.back()}
    >
      <ChevronLeft className="size-5" />
    </button>
  ) : (
    <Link to="/peta" aria-label="Kembali ke Peta" className={kelas}>
      <ChevronLeft className="size-5" />
    </Link>
  );
}
