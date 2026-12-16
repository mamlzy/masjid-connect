import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { PLACE_KIND_LABEL } from "@workspace/db/label";
import { Badge } from "@workspace/ui/components/badge";
import { buttonVariants } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import {
  BadgeCheck,
  CalendarClock,
  ChevronLeft,
  MapPin,
  Navigation,
  PencilLine,
} from "lucide-react";

import { TombolBerhenti } from "@/components/admin/tombol-berhenti";
import { AvatarPemateri } from "@/components/avatar-pemateri";
import { AksiSesi } from "@/components/bagikan/aksi-sesi";
import { TombolBagikan } from "@/components/bagikan/tombol-bagikan";
import { PerubahanSesi } from "@/components/perubahan/perubahan-sesi";
import { KartuSesi } from "@/components/tempat/kartu-sesi";
import { CatatanUsulanEdit, useUsulanEdit } from "@/components/usulan-edit/catatan-usulan-edit";
import { metaOg, tanggalSesi, urlHalaman } from "@/lib/bagikan";
import { bisaBerulang, unduhIcsBerulang } from "@/lib/kalender";
import { orpc, type Outputs } from "@/lib/orpc";
import { linkRute, namaPemateri } from "@/lib/tempat";
import { useZonaPengunjung } from "@/lib/use-lokasi";

type HalamanKajian = Outputs["bagikan"]["kajian"];

const kajianQuery = (id: string) => orpc.bagikan.kajian.queryOptions({ input: { id } });

/** Halaman satu Kajian: tujuan link yang dibagikan, dengan meta Open Graph. */
export const Route = createFileRoute("/kajian/$id")({
  loader: async ({ context, params }) => {
    try {
      const [data] = await Promise.all([
        context.queryClient.ensureQueryData(kajianQuery(params.id)),
        context.queryClient.prefetchQuery(
          orpc.usulanEdit.daftar.queryOptions({ input: { kajianId: params.id } }),
        ),
      ]);
      return { og: data.og };
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "NOT_FOUND" || code === "BAD_REQUEST") throw notFound();
      throw e;
    }
  },
  head: ({ loaderData, params }) => ({
    meta: loaderData ? metaOg("kajian", params.id, loaderData.og) : [{ title: "Masjid Connect" }],
  }),
  component: () => {
    const { id } = Route.useParams();
    const { data } = useQuery(kajianQuery(id));
    return data ? <IsiKajian data={data} /> : null;
  },
  notFoundComponent: () => (
    <main className="mx-auto max-w-lg px-4 pt-16">
      <h1 className="text-2xl font-extrabold">Kajian tidak ditemukan</h1>
      <Link to="/peta" className={cn(buttonVariants({ variant: "soft" }), "mt-4")}>
        Buka Peta
      </Link>
    </main>
  ),
});

function IsiKajian({ data }: { data: HalamanKajian }) {
  const { kajian, tempat, hariIni, og } = data;
  const zonaPengunjung = useZonaPengunjung();
  const usulan = kajian.status === "proposed";
  const rute = linkRute(tempat.lokasi);
  const mendatang = kajian.sesi.find((s) => s.tanggal >= hariIni);
  const usulanEdit = useUsulanEdit({ kajianId: kajian.id });

  return (
    <main className="mx-auto max-w-lg">
      <header className="bg-primary text-primary-foreground relative rounded-b-3xl px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-5">
        <Link
          to="/tempat/$id"
          params={{ id: tempat.id }}
          aria-label={`Kembali ke ${tempat.nama}`}
          className="mb-3 grid size-9 place-items-center rounded-full bg-white/15"
        >
          <ChevronLeft className="size-5" />
        </Link>
        <p className="text-sm font-bold opacity-85">{og.kartu.label}</p>
        <h1 className="mt-0.5 text-[22px] leading-tight font-extrabold tracking-tight">
          {kajian.judul}
        </h1>
        {kajian.tema ? <p className="mt-0.5 text-sm opacity-85">{kajian.tema}</p> : null}
        <p className="mt-2 flex items-center gap-1.5 text-sm font-bold">
          <CalendarClock className="size-4 shrink-0" />
          {og.kartu.baris[0]}
        </p>
      </header>

      <div className="px-4 pt-4 pb-6">
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          {usulan ? (
            <Badge variant="usulan">Belum terverifikasi</Badge>
          ) : (
            <Badge variant="terverifikasi">
              <BadgeCheck />
              Terverifikasi
            </Badge>
          )}
        </div>

        <CatatanUsulanEdit daftar={usulanEdit} className="mb-3" />

        {kajian.pemateri.length ? (
          <ul className="mb-3 grid gap-2">
            {kajian.pemateri.map((p) => (
              <li key={p.id} className="flex items-center gap-2 text-sm font-bold">
                <AvatarPemateri gender={p.gender} />
                {namaPemateri(p)}
              </li>
            ))}
          </ul>
        ) : null}

        <Link
          to="/tempat/$id"
          params={{ id: tempat.id }}
          className="bg-card shadow-soft flex items-start gap-2 rounded-xl border p-3"
        >
          <MapPin className="text-primary mt-0.5 size-4 shrink-0" />
          <span className="grid text-sm">
            <b className="font-extrabold">{tempat.nama}</b>
            <span className="text-muted-foreground text-xs">
              {[PLACE_KIND_LABEL[tempat.jenis], tempat.alamat].filter(Boolean).join(" · ")}
            </span>
          </span>
        </Link>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <TombolBagikan
            isi={() => ({
              judul: og.judul,
              teks: [`*${kajian.judul}*`, og.kartu.subjudul, og.kartu.baris[0], tempat.nama]
                .filter(Boolean)
                .join("\n"),
              url: urlHalaman(`/kajian/${kajian.id}`),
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
          {bisaBerulang(kajian) ? (
            <button
              type="button"
              className={cn(buttonVariants({ variant: "outline" }), "col-span-2")}
              onClick={() => unduhIcsBerulang(kajian, tempat, hariIni)}
            >
              <CalendarClock />
              Tambah ke kalender (berulang)
            </button>
          ) : null}
          {usulan ? null : (
            <Link
              to="/kajian/$id/edit"
              params={{ id: kajian.id }}
              className={cn(buttonVariants({ variant: "ghost" }), "col-span-2")}
            >
              <PencilLine />
              Usulkan perubahan jadwal
            </Link>
          )}
        </div>

        <AksiAdmin kajianId={kajian.id} tempatId={tempat.id} />

        <h2 className="mt-5 mb-2.5 text-[15px] font-extrabold tracking-tight">
          {kajian.jenis === "one_off" ? "Sesi" : "Sesi mendatang"}
        </h2>
        <div className="grid gap-2">
          {kajian.sesi.map((sesi) => (
            <section key={sesi.tanggal} aria-label={tanggalSesi(sesi)} className="grid gap-1">
              <h3
                className={cn(
                  "text-muted-foreground text-xs font-bold",
                  sesi === mendatang && "text-primary-ink",
                )}
              >
                {tanggalSesi(sesi)}
                {sesi.tanggal === hariIni ? " · hari ini" : ""}
              </h3>
              <KartuSesi
                kajian={kajian}
                sesi={sesi}
                zonaTempat={tempat.zonaWaktu}
                zonaPengunjung={zonaPengunjung}
              >
                {sesi.tanggal >= hariIni ? (
                  <AksiSesi kajian={kajian} sesi={sesi} tempat={tempat} hariIni={hariIni} />
                ) : null}
                <PerubahanSesi kajianId={kajian.id} sesi={sesi} hariIni={hariIni} />
              </KartuSesi>
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}

/** Hanya untuk Admin: tetapkan Kajian ini Berhenti langsung dari halamannya. */
function AksiAdmin({ kajianId, tempatId }: { kajianId: string; tempatId: string }) {
  const { data: saya } = useQuery(orpc.profil.saya.queryOptions());
  const navigate = useNavigate();
  if (saya?.peran !== "admin") return null;
  return (
    <div className="border-border mt-3 grid gap-2 rounded-xl border border-dashed p-3">
      <p className="text-muted-foreground text-xs font-bold tracking-wide uppercase">Admin</p>
      <TombolBerhenti
        kajianId={kajianId}
        className="justify-self-start"
        // Kajian Berhenti tidak punya halaman lagi.
        setelahBerhenti={() => void navigate({ to: "/tempat/$id", params: { id: tempatId } })}
      />
    </div>
  );
}
