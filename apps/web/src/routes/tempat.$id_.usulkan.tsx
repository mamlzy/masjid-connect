import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { HARI, namaHari, SHOLAT, type Hari, type NamaSholat } from "@workspace/jadwal";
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
import { Textarea } from "@workspace/ui/components/textarea";
import { ToggleGroup, ToggleGroupItem } from "@workspace/ui/components/toggle-group";
import { ChevronLeft } from "lucide-react";
import { useState, type ReactNode } from "react";

import { IsiDariPoster, TandaPeriksa } from "@/components/usulan/isi-dari-poster";
import { KajianMiripPanel, type KajianMirip } from "@/components/usulan/kajian-mirip";
import { PilihPemateri } from "@/components/usulan/pilih-pemateri";
import { masukDenganGoogle } from "@/lib/auth-client";
import { orpc } from "@/lib/orpc";
import { isiDariPoster, KOLOM_POSTER_DARI_ISIAN, type KolomPoster } from "@/lib/poster";
import { NAMA_SHOLAT } from "@/lib/tempat";
import {
  ISIAN_AWAL,
  keInput,
  NAMA_AUDIENS,
  validasiIsian,
  type Audiens,
  type IsianKajian,
  type JenisPola,
  type KesalahanIsian,
} from "@/lib/usulan-kajian";

const detailTempat = (id: string) => orpc.tempat.detail.queryOptions({ input: { id } });
const sesiSaya = orpc.profil.saya.queryOptions();

export const Route = createFileRoute("/tempat/$id_/usulkan")({
  loader: async ({ context, params }) => {
    try {
      return await context.queryClient.ensureQueryData(detailTempat(params.id));
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "NOT_FOUND" || code === "BAD_REQUEST") throw notFound();
      throw e;
    }
  },
  head: () => ({ meta: [{ title: "Usulkan kajian · Masjid Connect" }] }),
  component: HalamanUsulkan,
});

function HalamanUsulkan() {
  const { id } = Route.useParams();
  const { data: tempat } = useQuery(detailTempat(id));
  const { data: saya, isPending } = useQuery(sesiSaya);
  if (!tempat) return null;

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
          <h1 className="text-xl font-extrabold tracking-tight">Usulkan kajian</h1>
          <p className="text-muted-foreground truncate text-[13px]">{tempat.nama}</p>
        </div>
      </header>
      {isPending ? (
        <p className="text-muted-foreground">Memuat…</p>
      ) : saya ? (
        <FormUsulan tempatId={id} hariIni={tempat.hariIni} />
      ) : (
        <MasukDulu kembaliKe={`/tempat/${id}/usulkan`} />
      )}
    </main>
  );
}

function MasukDulu({ kembaliKe }: { kembaliKe: string }) {
  const [sedang, setSedang] = useState(false);
  return (
    <Card>
      <CardContent className="grid gap-3">
        <p className="font-bold">Masuk dulu untuk mengusulkan kajian.</p>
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

const JENIS_POLA: Record<JenisPola, string> = {
  mingguan: "Mingguan",
  bulanan: "Bulanan",
  sekali: "Sekali",
};

function FormUsulan({ tempatId, hariIni }: { tempatId: string; hariIni: string }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [isian, setIsian] = useState<IsianKajian>(ISIAN_AWAL);
  const [kesalahan, setKesalahan] = useState<KesalahanIsian>({});
  const [mirip, setMirip] = useState<KajianMirip[] | null>(null);
  // Kolom hasil poster yang kurang yakin; tanda hilang begitu Pengguna mengubahnya.
  const [ragu, setRagu] = useState<ReadonlySet<KolomPoster>>(new Set());
  const jatah = useQuery(orpc.usulan.jatah.queryOptions());

  // Setelah percobaan kirim pertama, pesan kesalahan ikut diperbarui saat Pengguna mengoreksi.
  const [sudahDicoba, setSudahDicoba] = useState(false);

  const ubah = (sebagian: Partial<IsianKajian>) => {
    const baru = { ...isian, ...sebagian };
    setIsian(baru);
    if (sudahDicoba) setKesalahan(validasiIsian(baru, hariIni));
    setMirip(null);
    const diubah = Object.keys(sebagian).map(
      (k) => KOLOM_POSTER_DARI_ISIAN[k as keyof IsianKajian],
    );
    if (diubah.some((k) => k && ragu.has(k))) {
      setRagu(new Set([...ragu].filter((k) => !diubah.includes(k))));
    }
  };

  const isiPoster = (hasil: Parameters<typeof isiDariPoster>[1]) => {
    const terbaca = isiDariPoster(isian, hasil);
    setIsian(terbaca.isian);
    if (sudahDicoba) setKesalahan(validasiIsian(terbaca.isian, hariIni));
    setMirip(null);
    setRagu(new Set(terbaca.ragu));
    return { terisi: terbaca.terisi.length, ragu: terbaca.ragu.length };
  };

  const kirim = useMutation(
    orpc.kajian.usulkan.mutationOptions({
      onSuccess: async (hasil) => {
        if (hasil.hasil === "duplikat") {
          setMirip(hasil.duplikat);
          requestAnimationFrame(() =>
            document
              .getElementById("kajian-mirip")
              ?.scrollIntoView({ behavior: "smooth", block: "center" }),
          );
          return;
        }
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: orpc.tempat.key() }),
          queryClient.invalidateQueries({ queryKey: orpc.usulan.key() }),
        ]);
        await navigate({ to: "/tempat/$id", params: { id: tempatId } });
      },
    }),
  );

  const ajukan = (bukanDuplikat: boolean) => {
    const salah = validasiIsian(isian, hariIni);
    setSudahDicoba(true);
    setKesalahan(salah);
    if (Object.keys(salah).length) return;
    kirim.mutate({ ...keInput(tempatId, isian), bukanDuplikat });
  };

  const sisa = jatah.data?.sisa;

  return (
    <form
      noValidate
      className="grid gap-6 pb-8"
      onSubmit={(e) => {
        e.preventDefault();
        ajukan(false);
      }}
    >
      <IsiDariPoster hariIni={hariIni} onHasil={isiPoster} />

      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="judul">
            Judul
            <TandaPeriksa tampil={ragu.has("judul")} />
          </FieldLabel>
          <Input
            id="judul"
            placeholder="Misal: Kajian Tafsir Juz 'Amma"
            value={isian.judul}
            aria-invalid={kesalahan.judul ? true : undefined}
            onValueChange={(judul) => ubah({ judul })}
          />
          <FieldError>{kesalahan.judul}</FieldError>
        </Field>

        <FieldSet>
          <FieldLegend>
            Jadwal
            <TandaPeriksa tampil={ragu.has("pola")} />
          </FieldLegend>
          <Pilihan
            label="Jenis jadwal"
            nilai={isian.jenisPola}
            opsi={JENIS_POLA}
            onUbah={(jenisPola) => ubah({ jenisPola })}
          />
          {isian.jenisPola === "mingguan" ? (
            <PilihanBanyak
              label="Hari"
              nilai={isian.hariMingguan}
              opsi={NAMA_HARI}
              onUbah={(hariMingguan) => ubah({ hariMingguan })}
            />
          ) : isian.jenisPola === "bulanan" ? (
            <>
              <Pilihan
                label="Hari"
                nilai={isian.hariBulanan}
                opsi={NAMA_HARI}
                onUbah={(hariBulanan) => ubah({ hariBulanan })}
              />
              <PilihanBanyak
                label="Pekan ke-"
                nilai={isian.pekanKe.map(String)}
                opsi={{ 1: "1", 2: "2", 3: "3", 4: "4", 5: "5" }}
                onUbah={(pekan) => ubah({ pekanKe: pekan.map(Number) })}
              />
              <FieldDescription>Misal Sabtu pekan ke-1 dan ke-3 setiap bulan.</FieldDescription>
            </>
          ) : (
            <Input
              type="date"
              aria-label="Tanggal"
              min={hariIni}
              value={isian.tanggal}
              aria-invalid={kesalahan.pola ? true : undefined}
              onValueChange={(tanggal) => ubah({ tanggal })}
            />
          )}
          <FieldError>{kesalahan.pola}</FieldError>
        </FieldSet>

        <FieldSet>
          <FieldLegend>
            Waktu
            <TandaPeriksa tampil={ragu.has("waktu")} />
          </FieldLegend>
          <Pilihan
            label="Jenis waktu"
            nilai={isian.jenisWaktu}
            opsi={{ jam: "Jam pasti", bada: "Ba'da sholat" }}
            onUbah={(jenisWaktu) => ubah({ jenisWaktu })}
          />
          {isian.jenisWaktu === "jam" ? (
            <Input
              type="time"
              aria-label="Jam mulai"
              value={isian.jam}
              aria-invalid={kesalahan.waktu ? true : undefined}
              onValueChange={(jam) => ubah({ jam })}
              className="w-36"
            />
          ) : (
            <Pilihan
              label="Sholat"
              nilai={isian.sholat}
              opsi={NAMA_SHOLAT_OPSI}
              onUbah={(sholat) => ubah({ sholat })}
            />
          )}
          <FieldError>{kesalahan.waktu}</FieldError>
        </FieldSet>

        <FieldSet>
          <FieldLegend>
            Pemateri
            <TandaPeriksa tampil={ragu.has("pemateri")} />
          </FieldLegend>
          <PilihPemateri
            nilai={isian.pemateri}
            onUbah={(pemateri) => ubah({ pemateri })}
            kesalahan={kesalahan}
          />
        </FieldSet>

        <FieldSet>
          <FieldLegend>Lainnya (opsional)</FieldLegend>
          <Field>
            <FieldLabel htmlFor="tema">
              Tema atau kitab
              <TandaPeriksa tampil={ragu.has("tema")} />
            </FieldLabel>
            <Input
              id="tema"
              placeholder="Misal: Riyadhus Shalihin"
              value={isian.tema}
              onValueChange={(tema) => ubah({ tema })}
            />
          </Field>
          <Pilihan
            label="Audiens"
            nilai={isian.audiens}
            opsi={NAMA_AUDIENS}
            onUbah={(audiens: Audiens) => ubah({ audiens })}
          />
          <Field>
            <FieldLabel htmlFor="link-live">
              Link live
              <TandaPeriksa tampil={ragu.has("linkLive")} />
            </FieldLabel>
            <Input
              id="link-live"
              type="url"
              inputMode="url"
              placeholder="https://youtube.com/…"
              value={isian.linkLive}
              aria-invalid={kesalahan.linkLive ? true : undefined}
              onValueChange={(linkLive) => ubah({ linkLive })}
            />
            <FieldError>{kesalahan.linkLive}</FieldError>
          </Field>
          <Field>
            <FieldLabel htmlFor="catatan">Catatan</FieldLabel>
            <Textarea
              id="catatan"
              placeholder="Misal: khusus pekan pertama di lantai 2"
              value={isian.catatan}
              onChange={(e) => ubah({ catatan: e.target.value })}
            />
          </Field>
        </FieldSet>
      </FieldGroup>

      {mirip ? (
        <div id="kajian-mirip" className="scroll-mt-4">
          <KajianMiripPanel
            tempatId={tempatId}
            daftar={mirip}
            mengirim={kirim.isPending}
            onBukanDuplikat={() => ajukan(true)}
          />
        </div>
      ) : (
        <div className="grid gap-2">
          {kirim.error ? (
            <p role="alert" className="text-destructive text-sm font-semibold">
              {kirim.error.message}
            </p>
          ) : null}
          <Button type="submit" size="lg" disabled={kirim.isPending || sisa === 0}>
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
      )}
    </form>
  );
}

const NAMA_HARI = Object.fromEntries(HARI.map((h) => [h, namaHari(h)])) as Record<Hari, string>;
const NAMA_SHOLAT_OPSI = Object.fromEntries(SHOLAT.map((s) => [s, NAMA_SHOLAT[s]])) as Record<
  NamaSholat,
  string
>;

/** Pilih satu dari beberapa chip. */
function Pilihan<T extends string>({
  label,
  nilai,
  opsi,
  onUbah,
}: {
  label: string;
  nilai: T | null;
  opsi: Record<T, ReactNode>;
  onUbah: (nilai: T) => void;
}) {
  return (
    <ToggleGroup<T>
      aria-label={label}
      deselectable={false}
      value={nilai ? [nilai] : []}
      onValueChange={([v]) => v && onUbah(v)}
    >
      {(Object.keys(opsi) as T[]).map((k) => (
        <ToggleGroupItem key={k} value={k}>
          {opsi[k]}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** Pilih nol atau lebih chip. */
function PilihanBanyak<T extends string>({
  label,
  nilai,
  opsi,
  onUbah,
}: {
  label: string;
  nilai: T[];
  opsi: Record<T, ReactNode>;
  onUbah: (nilai: T[]) => void;
}) {
  return (
    <ToggleGroup<T> aria-label={label} multiple value={nilai} onValueChange={onUbah}>
      {(Object.keys(opsi) as T[]).map((k) => (
        <ToggleGroupItem key={k} value={k}>
          {opsi[k]}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
