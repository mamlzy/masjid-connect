import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { PLACE_KIND_LABEL } from "@workspace/db/label";
import { Button, buttonVariants } from "@workspace/ui/components/button";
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
import { CalendarPlus, ChevronLeft, ChevronRight, Crosshair, MapPin, X } from "lucide-react";
import { useRef, useState } from "react";

import { KotakCariPeta } from "@/components/peta/kotak-cari-peta";
import { PetaTempat, type Pandangan } from "@/components/peta/peta-tempat";
import { MasukDulu } from "@/components/usulan/masuk-dulu";
import { TempatMiripPanel } from "@/components/usulan/tempat-mirip";
import { aksiPilih, type HasilCariPeta, type SaranTempat } from "@/lib/cari-peta";
import { orpc, type Outputs } from "@/lib/orpc";
import { TENGAH_AWAL } from "@/lib/peta/config";
import type { FokusPeta, Titik } from "@/lib/peta/fokus";
import { useTema } from "@/lib/peta/use-tema";
import { useDebounce } from "@/lib/use-debounce";
import {
  CONTOH_NAMA,
  ISIAN_TEMPAT_AWAL,
  isiDariSaran,
  validasiTempat,
  type IsianTempat,
  type JenisTempat,
  type KesalahanTempat,
  type TempatMirip,
} from "@/lib/usulan-tempat";

import mapCss from "maplibre-gl/dist/maplibre-gl.css?url";

/** Pin baru dianggap cukup tepat mulai zoom ini (kira-kira satu blok bangunan). */
const ZOOM_MINIMAL = 16;

interface CariUsulkan {
  lat?: number;
  lng?: number;
  zoom?: number;
}

const angka = (x: unknown) => {
  const n = typeof x === "string" ? Number(x) : x;
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
};

export const Route = createFileRoute("/tempat/usulkan")({
  validateSearch: (search: Record<string, unknown>): CariUsulkan => ({
    lat: angka(search.lat),
    lng: angka(search.lng),
    zoom: angka(search.zoom),
  }),
  head: () => ({
    meta: [{ title: "Usulkan Tempat · Masjid Connect" }],
    links: [{ rel: "stylesheet", href: mapCss }],
  }),
  component: HalamanUsulkanTempat,
});

function HalamanUsulkanTempat() {
  const { data: saya, isPending } = useQuery(orpc.profil.saya.queryOptions());
  const cari = Route.useSearch();
  const kembaliKe = `/tempat/usulkan${cari.lat !== undefined && cari.lng !== undefined ? `?lat=${cari.lat}&lng=${cari.lng}&zoom=${cari.zoom ?? ZOOM_MINIMAL}` : ""}`;

  return (
    <main className="mx-auto max-w-lg px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <header className="mb-4 flex items-center gap-3">
        <Link
          to="/peta"
          aria-label="Kembali ke Peta"
          className="bg-card shadow-soft grid size-9 shrink-0 place-items-center rounded-full"
        >
          <ChevronLeft className="size-5" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold tracking-tight">Usulkan Tempat</h1>
          <p className="text-muted-foreground truncate text-[13px]">
            Aula, gedung, atau masjid yang belum ada di peta
          </p>
        </div>
      </header>
      {isPending ? (
        <p className="text-muted-foreground">Memuat…</p>
      ) : saya ? (
        <FormUsulanTempat awal={cari} />
      ) : (
        <MasukDulu pesan="Masuk dulu untuk mengusulkan Tempat." kembaliKe={kembaliKe} />
      )}
    </main>
  );
}

type PinTempat = Outputs["peta"]["tempat"]["tempat"][number];
const TANPA_TEMPAT: PinTempat[] = [];
/** Tempat untuk kartu "sudah ada di peta": dari pin `sekitar` atau dari hasil pencarian. */
type TempatTerpilih = Pick<PinTempat, "id" | "nama">;

function FormUsulanTempat({ awal }: { awal: CariUsulkan }) {
  const queryClient = useQueryClient();
  const tema = useTema();
  const [pandanganAwal] = useState(() =>
    awal.lat !== undefined && awal.lng !== undefined
      ? { lat: awal.lat, lng: awal.lng, zoom: Math.max(awal.zoom ?? ZOOM_MINIMAL, ZOOM_MINIMAL) }
      : undefined,
  );
  const [pandangan, setPandangan] = useState<Pandangan | null>(null);
  const [pin, setPin] = useState<Titik | null>(null);
  const [fokus, setFokus] = useState<FokusPeta | null>(null);
  const [terpilih, setTerpilih] = useState<TempatTerpilih | null>(null);
  const [lokasiGagal, setLokasiGagal] = useState(false);

  const [isian, setIsian] = useState<IsianTempat>(ISIAN_TEMPAT_AWAL);
  // Saran yang terakhir mengisi Nama/Jenis, untuk mengenali isian yang belum diubah Pengguna.
  const saranTerakhir = useRef<SaranTempat | null>(null);
  const [kesalahan, setKesalahan] = useState<KesalahanTempat>({});
  const [sudahDicoba, setSudahDicoba] = useState(false);
  const [dibuat, setDibuat] = useState<{ id: string; nama: string } | null>(null);
  const jatah = useQuery(orpc.usulan.jatah.queryOptions());

  const zoomCukup = (pandangan?.zoom ?? 0) >= ZOOM_MINIMAL;

  // Tempat yang sudah ada di sekitar pin, supaya Pengguna melihat tetangganya.
  const { data: sekitar } = useQuery(
    orpc.peta.tempat.queryOptions({
      input: pandangan ?? { batas: { barat: 0, selatan: 0, timur: 1, utara: 1 }, zoom: 0 },
      enabled: pandangan !== null && zoomCukup,
      placeholderData: keepPreviousData,
    }),
  );

  // Cek duplikat sambil mengetik dan menggeser pin.
  const cek = useDebounce(
    pin && isian.nama.trim().length >= 3 ? { nama: isian.nama.trim(), lokasi: pin } : null,
    400,
  );
  const { data: miripLangsung } = useQuery({
    ...orpc.tempat.cekDuplikat.queryOptions({
      input: cek ?? { nama: "", lokasi: { lat: 0, lng: 0 } },
    }),
    enabled: cek !== null && zoomCukup,
  });

  const kirim = useMutation(
    orpc.tempat.usulkan.mutationOptions({
      onSuccess: async (hasil, input) => {
        if (hasil.hasil === "duplikat") return;
        await Promise.all(
          [orpc.peta, orpc.usulan, orpc.admin].map((r) =>
            queryClient.invalidateQueries({ queryKey: r.key() }),
          ),
        );
        setDibuat({ id: hasil.tempat.id, nama: input.nama });
        window.scrollTo({ top: 0, behavior: "smooth" });
      },
    }),
  );
  const miripKirim: TempatMirip[] | null =
    kirim.data?.hasil === "duplikat" ? kirim.data.duplikat : null;
  const mirip = miripKirim ?? (miripLangsung?.length ? miripLangsung : null);

  const ubah = (sebagian: Partial<IsianTempat>) => {
    const baru = { ...isian, ...sebagian };
    setIsian(baru);
    if (sudahDicoba) setKesalahan(validasiTempat(baru));
    if (kirim.data || kirim.error) kirim.reset();
  };

  const ajukan = (bukanDuplikat: boolean) => {
    const salah = validasiTempat(isian);
    setSudahDicoba(true);
    setKesalahan(salah);
    if (Object.keys(salah).length || !pin || !zoomCukup || !isian.jenis) return;
    kirim.mutate({
      jenis: isian.jenis,
      nama: isian.nama.trim(),
      patokan: isian.patokan.trim() || undefined,
      lokasi: pin,
      bukanDuplikat,
    });
  };

  // Pin selalu di tengah peta, jadi ikut pindah ke hasil yang dipilih. Hasil area luas
  // (kota, kelurahan) membuat zoom < ZOOM_MINIMAL, dan chip "Perbesar peta" tetap muncul.
  // Masjid/musholla OSM yang belum menjadi Tempat mengisi Nama + Jenis bila Nama masih
  // kosong atau masih dari saran sebelumnya; cek duplikat lalu berjalan seperti saat
  // Nama diketik.
  const pilihHasil = (hasil: HasilCariPeta) => {
    const aksi = aksiPilih(hasil);
    setFokus(aksi.fokus);
    setTerpilih(aksi.tempat);
    const terisi = isiDariSaran(isian, aksi.saran, saranTerakhir.current);
    if (terisi === isian) return;
    saranTerakhir.current = aksi.saran;
    ubah(terisi);
  };

  const lokasiSaya = () => {
    setLokasiGagal(false);
    navigator.geolocation.getCurrentPosition(
      (pos) => setFokus({ lat: pos.coords.latitude, lng: pos.coords.longitude, zoom: 17 }),
      () => setLokasiGagal(true),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  if (dibuat) return <TempatDiusulkan tempat={dibuat} />;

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
      <FieldSet>
        <FieldLegend>Titik Tempat</FieldLegend>
        <div className="relative -mx-4 h-[44svh] min-h-72 overflow-hidden sm:mx-0 sm:rounded-xl">
          <PetaTempat
            tema={tema}
            tempat={zoomCukup ? (sekitar?.tempat ?? TANPA_TEMPAT) : TANPA_TEMPAT}
            cluster={[]}
            terpilih={terpilih?.id ?? null}
            ruangBawah={0}
            awal={pandanganAwal}
            fokus={fokus}
            onPandanganBerubah={setPandangan}
            onTengahBerubah={(titik) => {
              setPin(titik);
              if (kirim.data || kirim.error) kirim.reset();
            }}
            onPilih={(id) =>
              setTerpilih(id ? (sekitar?.tempat.find((t) => t.id === id) ?? null) : null)
            }
          />
          {/* Pin di tengah: peta yang digeser, ujung pin menunjuk titik tengah. */}
          <div
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-1/2 z-10 -translate-x-1/2 -translate-y-full"
          >
            <MapPin
              className="text-primary fill-primary-soft size-10 drop-shadow-md"
              strokeWidth={2.2}
            />
          </div>
          {/* Kotak pencarian melayang di atas; chip petunjuk zoom di bawahnya. */}
          <div className="pointer-events-none absolute inset-x-3 top-3 z-20 grid gap-2">
            <KotakCariPeta
              tengah={pin ?? pandanganAwal ?? TENGAH_AWAL}
              onPilih={pilihHasil}
              className="pointer-events-auto"
            />
            <p className="bg-card/95 shadow-soft mx-auto w-fit rounded-full px-3 py-1.5 text-center text-xs font-semibold">
              {zoomCukup ? "Geser peta sampai pin tepat di Tempat" : "Perbesar peta agar pin tepat"}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="shadow-soft absolute right-3 bottom-8 z-10"
            onClick={lokasiSaya}
          >
            <Crosshair />
            Lokasi saya
          </Button>
        </div>
        {lokasiGagal ? (
          <FieldDescription className="text-destructive">
            Lokasi tidak bisa dibaca. Geser peta secara manual.
          </FieldDescription>
        ) : null}
        {terpilih ? (
          <div className="bg-card flex items-center gap-2 rounded-xl border p-3 text-sm">
            <p className="min-w-0 flex-1">
              <span className="font-bold">{terpilih.nama}</span> sudah ada di peta.
            </p>
            <Link
              to="/tempat/$id"
              params={{ id: terpilih.id }}
              className={buttonVariants({ size: "sm", variant: "soft" })}
            >
              Buka
              <ChevronRight />
            </Link>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label="Tutup"
              onClick={() => setTerpilih(null)}
            >
              <X />
            </Button>
          </div>
        ) : null}
        {sudahDicoba && !zoomCukup ? (
          <FieldError>Perbesar peta dan taruh pin tepat di Tempat</FieldError>
        ) : null}
      </FieldSet>

      <FieldGroup>
        <FieldSet>
          <FieldLegend>Jenis</FieldLegend>
          <ToggleGroup<JenisTempat>
            aria-label="Jenis Tempat"
            deselectable={false}
            value={isian.jenis ? [isian.jenis] : []}
            onValueChange={([jenis]) => jenis && ubah({ jenis })}
          >
            {(Object.keys(PLACE_KIND_LABEL) as JenisTempat[]).map((j) => (
              <ToggleGroupItem key={j} value={j}>
                {PLACE_KIND_LABEL[j]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <FieldError>{kesalahan.jenis}</FieldError>
        </FieldSet>

        <Field>
          <FieldLabel htmlFor="nama">Nama</FieldLabel>
          <Input
            id="nama"
            placeholder={isian.jenis ? CONTOH_NAMA[isian.jenis] : "Misal: Aula Serbaguna RW 05"}
            value={isian.nama}
            aria-invalid={kesalahan.nama ? true : undefined}
            onValueChange={(nama) => ubah({ nama })}
          />
          <FieldError>{kesalahan.nama}</FieldError>
        </Field>

        <Field>
          <FieldLabel htmlFor="patokan">Alamat atau patokan (opsional)</FieldLabel>
          <Textarea
            id="patokan"
            placeholder="Misal: belakang pos ronda, sebelah lapangan voli"
            value={isian.patokan}
            aria-invalid={kesalahan.patokan ? true : undefined}
            onChange={(e) => ubah({ patokan: e.target.value })}
          />
          <FieldDescription>Bantu jamaah menemukan pintu masuknya.</FieldDescription>
          <FieldError>{kesalahan.patokan}</FieldError>
        </Field>
      </FieldGroup>

      {mirip ? (
        <TempatMiripPanel
          daftar={mirip}
          mengirim={kirim.isPending}
          onBukanDuplikat={() => ajukan(true)}
        />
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

/** Setelah terkirim: langsung lanjut mengusulkan Kajian di Tempat baru ini. */
function TempatDiusulkan({ tempat }: { tempat: { id: string; nama: string } }) {
  return (
    <Card>
      <CardContent className="grid gap-3">
        <div>
          <p className="text-lg font-extrabold tracking-tight">Tempat diusulkan</p>
          <p className="text-muted-foreground text-sm">
            {tempat.nama} sudah tampil di peta sebagai Usulan. Jamaah lain bisa mengonfirmasinya.
          </p>
        </div>
        <Link
          to="/tempat/$id/usulkan"
          params={{ id: tempat.id }}
          className={buttonVariants({ size: "lg" })}
        >
          <CalendarPlus />
          Usulkan kajian di sini
        </Link>
        <Link
          to="/tempat/$id"
          params={{ id: tempat.id }}
          className={buttonVariants({ variant: "soft" })}
        >
          Lihat Tempat
        </Link>
      </CardContent>
    </Card>
  );
}
