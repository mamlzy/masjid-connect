import { keepPreviousData, skipToken, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { sholatBerikutnya } from "@workspace/jadwal";
import { Button } from "@workspace/ui/components/button";
import { cn } from "@workspace/ui/lib/utils";
import { BadgeCheck, LocateFixed } from "lucide-react";
import type * as React from "react";
import { useState } from "react";

import {
  KartuSesiSekitar,
  SorotanSesi,
  type HasilSekitar,
  type SesiSekitar,
} from "@/components/beranda/kartu-sesi-sekitar";
import { KepalaBeranda, type SholatTampil } from "@/components/beranda/kepala-beranda";
import { BannerLokasi, MintaLokasi, PilihanKota } from "@/components/beranda/pilih-lokasi";
import { Ornamen } from "@/components/ornamen";
import { useHanyaTerverifikasi } from "@/lib/hanya-terverifikasi";
import { bannerLokasiTampil, namaLokasi, useLokasiAktif } from "@/lib/lokasi-aktif";
import { orpc } from "@/lib/orpc";
import { useZonaPengunjung } from "@/lib/use-lokasi";
import { useSekarang } from "@/lib/use-sekarang";

export const Route = createFileRoute("/")({ component: Beranda });

/** Sesi yang dimulai kurang dari ini dianggap masih berlangsung; yang lebih lama dilipat. */
const MASIH_BERLANGSUNG_MS = 90 * 60_000;

const kunci = (s: SesiSekitar) => `${s.kajian.id}:${s.sesi.tanggal}`;
const mulai = (s: SesiSekitar) => Date.parse(s.sesi.mulai);

function Beranda() {
  const lokasi = useLokasiAktif();
  const sekarang = useSekarang();
  const [panelLokasi, setPanelLokasi] = useState(false);

  const [hanyaTerverifikasi, setHanyaTerverifikasi] = useHanyaTerverifikasi();

  const { data, isPending, isError, refetch } = useQuery(
    orpc.sesi.sekitar.queryOptions({
      input: lokasi.lokasi
        ? { dari: lokasi.lokasi, filter: hanyaTerverifikasi ? { hanyaTerverifikasi } : undefined }
        : skipToken,
      placeholderData: keepPreviousData,
      refetchInterval: 60_000,
    }),
  );

  const sholat: SholatTampil | null = !data
    ? null
    : sekarang
      ? keTampil(sholatBerikutnya(data.pusat, new Date(sekarang)))
      : keTampil({ ...data.sholatBerikutnya, waktu: new Date(data.sholatBerikutnya.waktu) });

  const labelLokasi = lokasi.lokasi
    ? namaLokasi(lokasi.lokasi)
    : lokasi.izin === "memeriksa"
      ? "Mencari lokasi…"
      : null;

  const bannerTampil =
    lokasi.izin === "ditolak" &&
    sekarang !== null &&
    bannerLokasiTampil(lokasi.bannerDitutupPada, sekarang);

  return (
    <main className="mx-auto max-w-lg">
      <KepalaBeranda
        lokasi={labelLokasi}
        gantiLokasi={() => setPanelLokasi((buka) => !buka)}
        sholat={lokasi.lokasi ? sholat : null}
        sekarang={sekarang}
      >
        {panelLokasi ? (
          <div className="mt-3.5 grid gap-2 rounded-2xl bg-white/16 p-3 dark:bg-black/16">
            {lokasi.izin === "ditolak" ? null : (
              <Button
                size="sm"
                variant="secondary"
                className="justify-self-start"
                onClick={() => {
                  lokasi.mintaIzin();
                  setPanelLokasi(false);
                }}
              >
                <LocateFixed />
                Pakai lokasiku
              </Button>
            )}
            <PilihanKota
              kota={lokasi.lokasi?.jenis === "kota" ? lokasi.lokasi.kota : null}
              pilih={(kota) => {
                lokasi.pilihKota(kota);
                setPanelLokasi(false);
              }}
            />
          </div>
        ) : null}
      </KepalaBeranda>

      {bannerTampil ? <BannerLokasi tutup={() => lokasi.tutupBanner(sekarang)} /> : null}

      {!lokasi.lokasi ? (
        lokasi.izin === "memeriksa" ? (
          <Kerangka />
        ) : (
          <MintaLokasi
            ditolak={lokasi.izin === "ditolak" || lokasi.izin === "gagal"}
            mintaIzin={lokasi.mintaIzin}
            pilihKota={lokasi.pilihKota}
          />
        )
      ) : isPending ? (
        <Kerangka />
      ) : isError ? (
        <div className="text-muted-foreground mx-4 mt-4 grid justify-items-start gap-2 text-sm">
          Gagal memuat kajian di sekitar.
          <Button size="sm" variant="outline" onClick={() => refetch()}>
            Coba lagi
          </Button>
        </div>
      ) : (
        <IsiBeranda
          data={data}
          sekarang={sekarang}
          hanyaTerverifikasi={hanyaTerverifikasi}
          ubahHanyaTerverifikasi={setHanyaTerverifikasi}
        />
      )}
    </main>
  );
}

function keTampil(s: { sholat: SholatTampil["sholat"]; jam: string; waktu: Date }): SholatTampil {
  return { sholat: s.sholat, jam: s.jam, waktu: s.waktu.getTime() };
}

function IsiBeranda({
  data,
  sekarang,
  hanyaTerverifikasi,
  ubahHanyaTerverifikasi,
}: {
  data: HasilSekitar;
  sekarang: number | null;
  hanyaTerverifikasi: boolean;
  ubahHanyaTerverifikasi: (aktif: boolean) => void;
}) {
  const zonaPengunjung = useZonaPengunjung();
  const [lihatLewat, setLihatLewat] = useState(false);

  // Sorotan dari server dipakai sampai jam klien jalan; setelah itu dihitung ulang supaya
  // Sesi yang baru dimulai tidak tetap disorot sampai refetch berikutnya.
  const sorotan = sekarang
    ? (data.sesi.find((s) => !s.sesi.libur && mulai(s) > sekarang) ?? null)
    : data.sorotan;
  const lain = data.sesi.filter((s) => !sorotan || kunci(s) !== kunci(sorotan));
  const sudahLewat = sekarang
    ? lain.filter((s) => mulai(s) <= sekarang - MASIH_BERLANGSUNG_MS)
    : [];
  const daftar = lihatLewat ? lain : lain.filter((s) => !sudahLewat.includes(s));

  return (
    <>
      {sorotan ? (
        <>
          <JudulBagian>Sebentar lagi di dekatmu</JudulBagian>
          <SorotanSesi item={sorotan} zonaPengunjung={zonaPengunjung} />
        </>
      ) : null}

      <JudulBagian
        tautan={
          <Link to="/peta" className="text-primary-ink text-xs font-bold">
            Lihat peta
          </Link>
        }
      >
        Hari ini di sekitarmu
      </JudulBagian>
      <div className="mx-4 grid gap-2.5 pb-4">
        <button
          type="button"
          aria-pressed={hanyaTerverifikasi}
          onClick={() => ubahHanyaTerverifikasi(!hanyaTerverifikasi)}
          className={cn(
            "inline-flex h-8 items-center gap-1 justify-self-start rounded-full border px-3 text-xs font-semibold [&>svg]:size-3.5",
            hanyaTerverifikasi
              ? "bg-primary text-primary-foreground border-transparent"
              : "bg-card text-foreground border-border",
          )}
        >
          <BadgeCheck />
          Hanya terverifikasi
        </button>
        {sudahLewat.length ? (
          <button
            type="button"
            onClick={() => setLihatLewat((v) => !v)}
            className="text-muted-foreground justify-self-start text-xs font-semibold underline-offset-4 hover:underline"
          >
            {lihatLewat
              ? "Sembunyikan yang sudah lewat"
              : `Lihat ${sudahLewat.length} kajian yang sudah lewat`}
          </button>
        ) : null}
        {daftar.map((s) => (
          <KartuSesiSekitar
            key={kunci(s)}
            item={s}
            sedangBerlangsung={
              sekarang !== null &&
              !s.sesi.libur &&
              mulai(s) <= sekarang &&
              mulai(s) > sekarang - MASIH_BERLANGSUNG_MS
            }
          />
        ))}
        {!daftar.length && !sorotan ? <Kosong /> : null}
        {!daftar.length && sorotan ? (
          <p className="text-muted-foreground text-center text-xs">
            Tidak ada kajian lain hari ini.
          </p>
        ) : null}
      </div>
    </>
  );
}

function JudulBagian({
  children,
  tautan,
}: {
  children: React.ReactNode;
  tautan?: React.ReactNode;
}) {
  return (
    <div className="mx-4 mt-[18px] mb-2.5 flex items-baseline justify-between">
      <h2 className="text-[15px] font-extrabold tracking-tight">{children}</h2>
      {tautan}
    </div>
  );
}

function Kosong() {
  return (
    <div className="bg-card relative grid justify-items-center gap-2 overflow-hidden rounded-xl border px-4 py-8 text-center">
      <Ornamen className="text-primary opacity-[0.07]" />
      <p className="relative text-sm font-bold">Belum ada kajian hari ini di sekitarmu</p>
      <Link to="/peta" className="text-primary-ink relative text-xs font-bold">
        Cari di peta
      </Link>
    </div>
  );
}

function Kerangka() {
  return (
    <div aria-busy className="mx-4 mt-[18px] grid gap-2.5">
      <span className="sr-only">Memuat…</span>
      <div className="bg-secondary h-4 w-40 animate-pulse rounded" />
      <div className="bg-card h-44 animate-pulse rounded-xl border" />
      <div className="bg-card h-24 animate-pulse rounded-xl border" />
      <div className="bg-card h-24 animate-pulse rounded-xl border" />
    </div>
  );
}
