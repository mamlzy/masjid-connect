import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { Button } from "@workspace/ui/components/button";
import { Card, CardContent } from "@workspace/ui/components/card";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@workspace/ui/components/field";
import { Input } from "@workspace/ui/components/input";
import { ChevronLeft, LocateFixed } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Pilihan, PilihanBanyak } from "@/components/usulan/isian-jadwal";
import { masukDenganGoogle } from "@/lib/auth-client";
import { orpc } from "@/lib/orpc";
import {
  formatJarak,
  jarakMeter,
  NAMA_FASILITAS,
  NAMA_JENIS_TEMPAT,
  type DetailTempat,
} from "@/lib/tempat";

const detailTempat = (id: string) => orpc.tempat.detail.queryOptions({ input: { id } });

type Fasilitas = DetailTempat["fasilitas"][number];
type JenisTempat = DetailTempat["jenis"];

/** Usulan Edit sebuah Tempat Terverifikasi: nama, jenis, posisi, patokan, fasilitas. */
export const Route = createFileRoute("/tempat/$id_/edit")({
  loader: async ({ context, params }) => {
    try {
      await context.queryClient.ensureQueryData(detailTempat(params.id));
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "NOT_FOUND" || code === "BAD_REQUEST") throw notFound();
      throw e;
    }
  },
  head: () => ({ meta: [{ title: "Koreksi Tempat · Masjid Connect" }] }),
  component: HalamanEdit,
});

function HalamanEdit() {
  const { id } = Route.useParams();
  const { data: tempat } = useQuery(detailTempat(id));
  const { data: saya, isPending } = useQuery(orpc.profil.saya.queryOptions());
  if (!tempat) return null;

  let isi: ReactNode;
  if (isPending) isi = <p className="text-muted-foreground">Memuat…</p>;
  else if (!saya) isi = <MasukDulu kembaliKe={`/tempat/${id}/edit`} />;
  else if (tempat.status !== "terverifikasi") {
    isi = (
      <Card>
        <CardContent className="text-sm">
          Tempat ini belum terverifikasi. Bila datanya salah, pilih “Tidak sesuai” di halamannya.
        </CardContent>
      </Card>
    );
  } else isi = <FormEdit tempat={tempat} />;

  return (
    <main className="mx-auto max-w-lg px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <header className="mb-4 flex items-center gap-3">
        <Link
          to="/tempat/$id"
          params={{ id }}
          aria-label="Kembali"
          className="bg-card shadow-soft grid size-9 shrink-0 place-items-center rounded-full"
        >
          <ChevronLeft className="size-5" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold tracking-tight">Koreksi Tempat</h1>
          <p className="text-muted-foreground truncate text-[13px]">{tempat.nama}</p>
        </div>
      </header>
      {isi}
    </main>
  );
}

function MasukDulu({ kembaliKe }: { kembaliKe: string }) {
  const [sedang, setSedang] = useState(false);
  return (
    <Card>
      <CardContent className="grid gap-3">
        <p className="font-bold">Masuk dulu untuk mengoreksi data Tempat.</p>
        <Button
          size="lg"
          disabled={sedang}
          onClick={() => {
            setSedang(true);
            void masukDenganGoogle(kembaliKe).finally(() => setSedang(false));
          }}
        >
          Masuk dengan Google
        </Button>
      </CardContent>
    </Card>
  );
}

function FormEdit({ tempat }: { tempat: DetailTempat }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [nama, setNama] = useState(tempat.nama);
  const [jenis, setJenis] = useState<JenisTempat>(tempat.jenis);
  const [alamat, setAlamat] = useState(tempat.alamat ?? "");
  const [fasilitas, setFasilitas] = useState<Fasilitas[]>(tempat.fasilitas);
  const [lokasi, setLokasi] = useState<{ lat: number; lng: number } | null>(null);
  const [cariLokasi, setCariLokasi] = useState<"diam" | "mencari" | "gagal">("diam");
  const [sudahAda, setSudahAda] = useState(false);
  const jatah = useQuery(orpc.usulan.jatah.queryOptions());

  const kirim = useMutation(
    orpc.usulanEdit.usulkanTempat.mutationOptions({
      onSuccess: async (hasil) => {
        await Promise.all(
          [orpc.usulanEdit, orpc.usulan, orpc.konfirmasi].map((r) =>
            queryClient.invalidateQueries({ queryKey: r.key() }),
          ),
        );
        if (hasil.hasil === "sudah_ada") return setSudahAda(true);
        await navigate({ to: "/tempat/$id", params: { id: tempat.id } });
      },
    }),
  );

  const pakaiLokasiSaya = () => {
    if (!("geolocation" in navigator)) return setCariLokasi("gagal");
    setCariLokasi("mencari");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLokasi({ lat: p.coords.latitude, lng: p.coords.longitude });
        setCariLokasi("diam");
      },
      () => setCariLokasi("gagal"),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  };

  const sisa = jatah.data?.sisa;

  return (
    <form
      noValidate
      className="grid gap-6 pb-8"
      onSubmit={(e) => {
        e.preventDefault();
        kirim.mutate({
          tempatId: tempat.id,
          nama: nama.trim(),
          jenis,
          alamat: alamat.trim(),
          fasilitas,
          ...(lokasi && { lokasi }),
        });
      }}
    >
      <p className="text-muted-foreground text-sm">
        Ubah yang salah atau belum ada. Data lama tetap tampil sampai koreksimu dikonfirmasi jamaah.
      </p>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="nama">Nama</FieldLabel>
          <Input id="nama" value={nama} onValueChange={setNama} />
        </Field>
        <FieldSet>
          <FieldLegend>Jenis</FieldLegend>
          <Pilihan label="Jenis Tempat" nilai={jenis} opsi={NAMA_JENIS_TEMPAT} onUbah={setJenis} />
        </FieldSet>
        <Field>
          <FieldLabel htmlFor="alamat">Alamat atau patokan</FieldLabel>
          <Input
            id="alamat"
            placeholder="Misal: samping pasar, lantai 2"
            value={alamat}
            onValueChange={setAlamat}
          />
        </Field>
        <FieldSet>
          <FieldLegend>Fasilitas</FieldLegend>
          <PilihanBanyak
            label="Fasilitas"
            nilai={fasilitas}
            opsi={NAMA_FASILITAS}
            onUbah={setFasilitas}
          />
        </FieldSet>
        <FieldSet>
          <FieldLegend>Posisi</FieldLegend>
          <FieldDescription>
            Pin salah tempat? Berdiri di depan Tempat ini lalu pakai lokasimu sekarang.
          </FieldDescription>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="soft"
              disabled={cariLokasi === "mencari"}
              onClick={pakaiLokasiSaya}
            >
              <LocateFixed />
              {cariLokasi === "mencari" ? "Mencari lokasi…" : "Pakai lokasi saya"}
            </Button>
            {lokasi ? (
              <>
                <span className="text-sm">
                  Pin dipindah {formatJarak(jarakMeter(tempat.lokasi, lokasi))}
                </span>
                <Button type="button" variant="ghost" size="sm" onClick={() => setLokasi(null)}>
                  Batal
                </Button>
              </>
            ) : null}
          </div>
          {cariLokasi === "gagal" ? <FieldError>Lokasi tidak bisa dibaca.</FieldError> : null}
        </FieldSet>
      </FieldGroup>

      <div className="grid gap-2">
        {sudahAda ? (
          <output className="text-primary-ink block text-sm font-semibold">
            Koreksi yang sama sudah ada. Beri Konfirmasi di halaman Tempat.
          </output>
        ) : null}
        {kirim.error ? (
          <p role="alert" className="text-destructive text-sm font-semibold">
            {kirim.error.message}
          </p>
        ) : null}
        <Button type="submit" size="lg" disabled={kirim.isPending || sisa === 0}>
          {kirim.isPending ? "Mengirim…" : "Kirim koreksi"}
        </Button>
        {jatah.data ? (
          <p className="text-muted-foreground text-center text-xs">
            {sisa === 0
              ? `Batas ${jatah.data.batas} Usulan per hari tercapai. Coba lagi besok.`
              : `Sisa ${sisa} dari ${jatah.data.batas} Usulan hari ini.`}
          </p>
        ) : null}
      </div>
    </form>
  );
}
