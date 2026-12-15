import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KOTA, KOTA_IDS, type KotaId } from "@workspace/db/kota";
import { useCallback, useEffect, useState } from "react";

import { orpc } from "@/lib/orpc";
import { simpanLokal, useNilaiLokal } from "@/lib/penyimpanan-lokal";
import { jarakMeter } from "@/lib/tempat";

/**
 * Lokasi aktif Beranda: koordinat browser bila diizinkan, kalau tidak kota pilihan
 * (disimpan di profil untuk Pengguna, localStorage untuk pengunjung).
 */
export type LokasiAktif =
  | { jenis: "koordinat"; lat: number; lng: number }
  | { jenis: "kota"; kota: KotaId };

/**
 * - `memeriksa`: belum tahu (SSR / sebelum Permissions API menjawab)
 * - `tanya`: browser belum pernah ditanya; minta izin hanya lewat tombol, dengan konteks
 * - `diizinkan` / `ditolak`
 * - `gagal`: diizinkan tetapi posisi tidak didapat, atau browser tanpa geolokasi
 */
export type IzinLokasi = "memeriksa" | "tanya" | "diizinkan" | "ditolak" | "gagal";

const KUNCI_KOTA = "mc:kota";
const KUNCI_BANNER = "mc:banner-lokasi-ditutup";

/** Banner panduan lokasi muncul paling sering sekali tiap 14 hari. */
export const JEDA_BANNER_LOKASI_MS = 14 * 24 * 60 * 60 * 1000;

export function bannerLokasiTampil(ditutupPada: number | null, sekarang: number): boolean {
  return ditutupPada === null || sekarang - ditutupPada >= JEDA_BANNER_LOKASI_MS;
}

export function useLokasiAktif() {
  const queryClient = useQueryClient();
  const sesiSaya = orpc.profil.saya.queryOptions();
  const { data: saya } = useQuery(sesiSaya);
  const ubahProfil = useMutation(
    orpc.profil.ubah.mutationOptions({
      onSuccess: (profil) => queryClient.setQueryData(sesiSaya.queryKey, profil),
    }),
  );

  const [izin, setIzin] = useState<IzinLokasi>("memeriksa");
  const [koordinat, setKoordinat] = useState<{ lat: number; lng: number } | null>(null);
  /** Pengguna memilih kota sendiri meski lokasi tersedia (berlaku sampai muat ulang). */
  const [kotaManual, setKotaManual] = useState(false);

  const ambilPosisi = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setIzin("gagal");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setKoordinat({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setIzin("diizinkan");
      },
      (galat) => setIzin(galat.code === galat.PERMISSION_DENIED ? "ditolak" : "gagal"),
      { maximumAge: 5 * 60_000, timeout: 15_000 },
    );
  }, []);

  useEffect(() => {
    let aktif = true;
    const terapkan = (state: PermissionState) => {
      if (!aktif) return;
      if (state === "granted") ambilPosisi();
      else setIzin(state === "denied" ? "ditolak" : "tanya");
    };
    if (!navigator.permissions) {
      // Tanpa Permissions API (browser lama) kita tidak tahu; tawarkan tombol izin.
      queueMicrotask(() => terapkan("prompt"));
      return () => {
        aktif = false;
      };
    }
    let status: PermissionStatus | undefined;
    const berubah = () => status && terapkan(status.state);
    navigator.permissions
      .query({ name: "geolocation" })
      .then((s) => {
        status = s;
        s.addEventListener("change", berubah);
        terapkan(s.state);
      })
      .catch(() => terapkan("prompt"));
    return () => {
      aktif = false;
      status?.removeEventListener("change", berubah);
    };
  }, [ambilPosisi]);

  const kotaLokal = useNilaiLokal(KUNCI_KOTA);
  const kota =
    saya?.kota ?? (KOTA_IDS.includes(kotaLokal as KotaId) ? (kotaLokal as KotaId) : null);

  const pilihKota = (baru: KotaId) => {
    setKotaManual(true);
    simpanLokal(KUNCI_KOTA, baru);
    if (saya) ubahProfil.mutate({ kota: baru });
  };

  const ditutupPada = Number(useNilaiLokal(KUNCI_BANNER)) || null;
  const tutupBanner = (sekarang: number) => simpanLokal(KUNCI_BANNER, String(sekarang));

  const lokasi: LokasiAktif | null =
    koordinat && !(kotaManual && kota)
      ? { jenis: "koordinat", ...koordinat }
      : kota
        ? { jenis: "kota", kota }
        : null;

  return {
    izin,
    lokasi,
    kota,
    /** Memunculkan permintaan izin lokasi browser (hanya dari tombol), atau kembali ke GPS. */
    mintaIzin: () => {
      setKotaManual(false);
      ambilPosisi();
    },
    pilihKota,
    bannerDitutupPada: ditutupPada,
    tutupBanner,
  };
}

/** "Jakarta" untuk kota pilihan; untuk koordinat, kota pilihan terdekat bila dalam 30 km. */
export function namaLokasi(lokasi: LokasiAktif): string {
  if (lokasi.jenis === "kota") return KOTA.find((k) => k.id === lokasi.kota)!.nama;
  const terdekat = KOTA.map((k) => ({
    nama: k.nama,
    jarak: jarakMeter(lokasi, { lat: k.pusat.y, lng: k.pusat.x }),
  })).toSorted((a, b) => a.jarak - b.jarak)[0]!;
  return terdekat.jarak <= 30_000 ? `Sekitar ${terdekat.nama}` : "Lokasimu saat ini";
}
