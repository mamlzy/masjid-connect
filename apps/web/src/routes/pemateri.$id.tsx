import { useQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  Link,
  notFound,
  redirect,
  useCanGoBack,
  useRouter,
} from "@tanstack/react-router";
import { namaHari } from "@workspace/jadwal";
import { Badge } from "@workspace/ui/components/badge";
import { buttonVariants } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { BadgeCheck, ChevronLeft, ChevronRight, ExternalLink, MapPin } from "lucide-react";

import { AvatarPemateri } from "@/components/avatar-pemateri";
import { UsulkanFotoPemateri } from "@/components/pemateri/usulkan-foto";
import { KartuSesi } from "@/components/tempat/kartu-sesi";
import { orpc } from "@/lib/orpc";
import { labelLink, namaLengkap, type ProfilPemateri } from "@/lib/pemateri";
import { formatJarak, formatTanggalPendek, jarakMeter } from "@/lib/tempat";
import { useLokasiPengunjung, useZonaPengunjung } from "@/lib/use-lokasi";

const profilPemateri = (id: string) => orpc.pemateri.profil.queryOptions({ input: { id } });

export const Route = createFileRoute("/pemateri/$id")({
  loader: async ({ context, params }) => {
    let profil: ProfilPemateri;
    try {
      profil = await context.queryClient.ensureQueryData(profilPemateri(params.id));
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "NOT_FOUND" || code === "BAD_REQUEST") throw notFound();
      throw e;
    }
    // Pemateri yang sudah digabung Admin: link lama pindah ke profil tujuannya.
    if (profil.id !== params.id) {
      throw redirect({
        to: "/pemateri/$id",
        params: { id: profil.id },
        replace: true,
        statusCode: 301,
      });
    }
    return profil;
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData ? `${namaLengkap(loaderData)} · Masjid Connect` : "Masjid Connect" },
    ],
  }),
  component: HalamanPemateri,
  notFoundComponent: () => (
    <main className="mx-auto max-w-lg px-4 pt-16">
      <TombolKembali className="mb-4" />
      <h1 className="text-2xl font-extrabold">Pemateri tidak ditemukan</h1>
    </main>
  ),
});

function HalamanPemateri() {
  const { id } = Route.useParams();
  const { data: profil } = useQuery(profilPemateri(id));
  if (!profil) return null;
  return <IsiPemateri profil={profil} />;
}

function IsiPemateri({ profil }: { profil: ProfilPemateri }) {
  const zonaPengunjung = useZonaPengunjung();
  const lokasiPengunjung = useLokasiPengunjung();
  const usulan = profil.status === "proposed";

  // Sesi pekan ini dari semua Tempat, dikelompokkan per tanggal (lokal Tempat).
  const sesi = profil.kajian
    .flatMap((kajian) => kajian.sesi.map((s) => ({ kajian, sesi: s })))
    .toSorted((a, b) => a.sesi.mulai.localeCompare(b.sesi.mulai));
  const perHari = profil.pekan
    .map((p) => ({ ...p, sesi: sesi.filter((s) => s.sesi.tanggal === p.tanggal) }))
    .filter((p) => p.sesi.length);

  return (
    <main className="mx-auto max-w-lg px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-6">
      <TombolKembali />

      <header className="mt-3 grid justify-items-center text-center">
        <AvatarPemateri
          gender={profil.gender}
          foto={profil.foto}
          className="ring-card shadow-soft size-24 ring-4"
          label={profil.foto ? `Foto ${profil.nama}` : `Foto ${profil.nama} belum ada`}
        />
        <h1
          className={cn(
            "mt-3 text-[22px] leading-tight font-extrabold tracking-tight",
            usulan && "text-muted-foreground",
          )}
        >
          {namaLengkap(profil)}
        </h1>
        {profil.alias.length ? (
          <p className="text-muted-foreground mt-0.5 text-[13px]">
            Dikenal juga: {profil.alias.join(", ")}
          </p>
        ) : null}
        <div className="mt-2">
          {usulan ? (
            <Badge variant="usulan">Belum terverifikasi</Badge>
          ) : (
            <Badge variant="terverifikasi">
              <BadgeCheck />
              Terverifikasi
            </Badge>
          )}
        </div>
        {profil.link.length ? (
          <ul className="mt-3.5 flex flex-wrap justify-center gap-2">
            {profil.link.map((url) => (
              <li key={url}>
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonVariants({ variant: "soft", size: "sm" })}
                >
                  <ExternalLink />
                  {labelLink(url)}
                </a>
              </li>
            ))}
          </ul>
        ) : null}
        <UsulkanFotoPemateri pemateriId={profil.id} adaFoto={!!profil.foto} />
      </header>

      <h2 className="mt-6 text-[15px] font-extrabold tracking-tight">Kajian pekan ini</h2>
      {perHari.length ? (
        <div className="mt-2.5 grid gap-4">
          {perHari.map((hari) => (
            <section key={hari.tanggal} aria-label={namaHari(hari.hari)}>
              <h3 className="text-muted-foreground mb-2 text-xs font-extrabold tracking-wide uppercase">
                {namaHari(hari.hari)}, {formatTanggalPendek(hari.tanggal)}
                {hari.tanggal === profil.hariIni ? " · Hari ini" : ""}
              </h3>
              <div className="grid gap-2">
                {hari.sesi.map(({ kajian, sesi: s }) => (
                  <div key={`${kajian.id}-${s.tanggal}`} className="grid gap-1">
                    <Link
                      to="/tempat/$id"
                      params={{ id: kajian.tempat.id }}
                      className="text-primary-ink flex items-center gap-1 px-1 text-xs font-bold"
                    >
                      <MapPin className="size-3.5 shrink-0" />
                      <span className="truncate">{kajian.tempat.nama}</span>
                      {lokasiPengunjung ? (
                        <span className="text-muted-foreground shrink-0 font-semibold">
                          · {formatJarak(jarakMeter(lokasiPengunjung, kajian.tempat.lokasi))}
                        </span>
                      ) : null}
                      <ChevronRight className="size-3.5 shrink-0" />
                    </Link>
                    <KartuSesi
                      kajian={kajian}
                      sesi={s}
                      zonaTempat={kajian.tempat.zonaWaktu}
                      zonaPengunjung={zonaPengunjung}
                    />
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <p className="text-muted-foreground bg-card mt-2.5 rounded-xl border px-3 py-4 text-center text-sm">
          Belum ada kajian pekan ini.
        </p>
      )}
    </main>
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
    <Link to="/cari" aria-label="Kembali ke Cari" className={kelas}>
      <ChevronLeft className="size-5" />
    </Link>
  );
}
