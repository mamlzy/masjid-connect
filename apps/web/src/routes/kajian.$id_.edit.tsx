import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { Button } from "@workspace/ui/components/button";
import { Card, CardContent } from "@workspace/ui/components/card";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@workspace/ui/components/field";
import { Input } from "@workspace/ui/components/input";
import { ChevronLeft } from "lucide-react";
import { useState, type ReactNode } from "react";

import { IsianJadwal, Pilihan } from "@/components/usulan/isian-jadwal";
import { PilihPemateri } from "@/components/usulan/pilih-pemateri";
import { masukDenganGoogle } from "@/lib/auth-client";
import { orpc, type Outputs } from "@/lib/orpc";
import { isianDariKajian, keInputEdit } from "@/lib/usulan-edit";
import {
  NAMA_AUDIENS,
  validasiIsian,
  type Audiens,
  type IsianKajian,
  type KesalahanIsian,
} from "@/lib/usulan-kajian";

type HalamanKajian = Outputs["bagikan"]["kajian"];

const kajianQuery = (id: string) => orpc.bagikan.kajian.queryOptions({ input: { id } });

/** Usulan Edit sebuah Kajian Terverifikasi: perubahan permanen, atau "sudah tidak ada". */
export const Route = createFileRoute("/kajian/$id_/edit")({
  loader: async ({ context, params }) => {
    try {
      await context.queryClient.ensureQueryData(kajianQuery(params.id));
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "NOT_FOUND" || code === "BAD_REQUEST") throw notFound();
      throw e;
    }
  },
  head: () => ({ meta: [{ title: "Usulkan perubahan · Masjid Connect" }] }),
  component: HalamanEdit,
});

function HalamanEdit() {
  const { id } = Route.useParams();
  const { data } = useQuery(kajianQuery(id));
  const { data: saya, isPending } = useQuery(orpc.profil.saya.queryOptions());
  if (!data) return null;

  let isi: ReactNode;
  if (isPending) isi = <p className="text-muted-foreground">Memuat…</p>;
  else if (!saya) isi = <MasukDulu kembaliKe={`/kajian/${id}/edit`} />;
  else if (data.kajian.status !== "terverifikasi") {
    isi = (
      <Card>
        <CardContent className="text-sm">
          Kajian ini belum terverifikasi. Bila datanya salah, pilih “Tidak sesuai” di halaman
          Tempat-nya.
        </CardContent>
      </Card>
    );
  } else isi = <FormEdit data={data} />;

  return (
    <main className="mx-auto max-w-lg px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <header className="mb-4 flex items-center gap-3">
        <Link
          to="/kajian/$id"
          params={{ id }}
          aria-label="Kembali"
          className="bg-card shadow-soft grid size-9 shrink-0 place-items-center rounded-full"
        >
          <ChevronLeft className="size-5" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold tracking-tight">Usulkan perubahan</h1>
          <p className="text-muted-foreground truncate text-[13px]">
            {data.kajian.judul} · {data.tempat.nama}
          </p>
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
        <p className="font-bold">Masuk dulu untuk mengusulkan perubahan.</p>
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

function FormEdit({ data }: { data: HalamanKajian }) {
  const { kajian, hariIni } = data;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"ubah" | "berhenti">("ubah");
  const [isian, setIsian] = useState<IsianKajian>(() => isianDariKajian(kajian));
  const [kesalahan, setKesalahan] = useState<KesalahanIsian>({});
  const [sudahDicoba, setSudahDicoba] = useState(false);
  const [sudahAda, setSudahAda] = useState(false);
  const jatah = useQuery(orpc.usulan.jatah.queryOptions());

  const ubah = (sebagian: Partial<IsianKajian>) => {
    const baru = { ...isian, ...sebagian };
    setIsian(baru);
    if (sudahDicoba) setKesalahan(validasiIsian(baru, hariIni));
  };

  const kirim = useMutation(
    orpc.usulanEdit.usulkanKajian.mutationOptions({
      onSuccess: async (hasil) => {
        await Promise.all(
          [orpc.usulanEdit, orpc.usulan, orpc.konfirmasi].map((r) =>
            queryClient.invalidateQueries({ queryKey: r.key() }),
          ),
        );
        if (hasil.hasil === "sudah_ada") return setSudahAda(true);
        await navigate({ to: "/kajian/$id", params: { id: kajian.id } });
      },
    }),
  );

  const ajukan = () => {
    if (mode === "berhenti") return kirim.mutate({ kajianId: kajian.id, berhenti: true });
    const salah = validasiIsian(isian, hariIni);
    setSudahDicoba(true);
    setKesalahan(salah);
    if (Object.keys(salah).length) return;
    kirim.mutate(keInputEdit(kajian.id, isian));
  };

  const sisa = jatah.data?.sisa;

  return (
    <form
      noValidate
      className="grid gap-6 pb-8"
      onSubmit={(e) => {
        e.preventDefault();
        ajukan();
      }}
    >
      <p className="text-muted-foreground text-sm">
        Untuk perubahan permanen. Libur atau ganti Pemateri satu kali dicatat lewat “Ada perubahan?”
        di kartu Sesi. Data lama tetap tampil sampai usulanmu dikonfirmasi jamaah.
      </p>
      <Pilihan
        label="Jenis usulan"
        nilai={mode}
        opsi={{ ubah: "Ubah jadwal atau data", berhenti: "Sudah tidak ada" }}
        onUbah={setMode}
      />

      {mode === "berhenti" ? (
        <Card>
          <CardContent className="text-sm">
            Kajian ini sudah tidak diadakan lagi. Setelah dikonfirmasi jamaah, kajian ini
            disembunyikan dari peta.
          </CardContent>
        </Card>
      ) : (
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="judul">Judul</FieldLabel>
            <Input
              id="judul"
              value={isian.judul}
              aria-invalid={kesalahan.judul ? true : undefined}
              onValueChange={(judul) => ubah({ judul })}
            />
            <FieldError>{kesalahan.judul}</FieldError>
          </Field>
          <IsianJadwal isian={isian} kesalahan={kesalahan} hariIni={hariIni} ubah={ubah} />
          <FieldSet>
            <FieldLegend>Pemateri tetap</FieldLegend>
            <PilihPemateri
              nilai={isian.pemateri}
              onUbah={(pemateri) => ubah({ pemateri })}
              kesalahan={kesalahan}
            />
          </FieldSet>
          <FieldSet>
            <FieldLegend>Lainnya</FieldLegend>
            <Field>
              <FieldLabel htmlFor="tema">Tema atau kitab</FieldLabel>
              <Input id="tema" value={isian.tema} onValueChange={(tema) => ubah({ tema })} />
            </Field>
            <Pilihan
              label="Audiens"
              nilai={isian.audiens}
              opsi={NAMA_AUDIENS}
              onUbah={(audiens: Audiens) => ubah({ audiens })}
            />
          </FieldSet>
        </FieldGroup>
      )}

      <div className="grid gap-2">
        {sudahAda ? (
          <output className="text-primary-ink block text-sm font-semibold">
            Usulan yang sama sudah ada. Beri Konfirmasi di halaman Kajian.
          </output>
        ) : null}
        {kirim.error ? (
          <p role="alert" className="text-destructive text-sm font-semibold">
            {kirim.error.message}
          </p>
        ) : null}
        <Button
          type="submit"
          size="lg"
          variant={mode === "berhenti" ? "destructive" : "default"}
          disabled={kirim.isPending || sisa === 0}
        >
          {kirim.isPending ? "Mengirim…" : "Kirim usulan"}
        </Button>
        {jatah.data ? (
          <p className="text-muted-foreground text-center text-xs">
            {sisa === 0
              ? `Batas ${jatah.data.batas} Usulan per hari tercapai. Coba lagi besok.`
              : `Sisa ${sisa} dari ${jatah.data.batas} Usulan hari ini${jatah.data.akunBaru ? " (akun baru)" : ""}.`}
          </p>
        ) : null}
      </div>
    </form>
  );
}
