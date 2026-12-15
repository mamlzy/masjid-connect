import { zonaDariIana, type ZonaWaktu } from "@workspace/jadwal";
import { useEffect, useState, useSyncExternalStore } from "react";

const tidakBerubah = () => () => {};

/**
 * Zona waktu Indonesia perangkat pengunjung, atau null (di server, atau di luar
 * Indonesia: tampilkan jam Tempat saja).
 */
export function useZonaPengunjung(): ZonaWaktu | null {
  return useSyncExternalStore(
    tidakBerubah,
    () => zonaDariIana(Intl.DateTimeFormat().resolvedOptions().timeZone),
    () => null,
  );
}

type Koordinat = { lat: number; lng: number };

/**
 * Lokasi pengunjung, hanya bila izin lokasi sudah diberikan sebelumnya. Hook ini tidak
 * pernah memunculkan permintaan izin; itu tugas Beranda.
 */
export function useLokasiPengunjung(): Koordinat | null {
  const [lokasi, setLokasi] = useState<Koordinat | null>(null);
  useEffect(() => {
    let aktif = true;
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((izin) => {
        if (izin.state !== "granted" || !aktif) return;
        navigator.geolocation.getCurrentPosition(
          (pos) => aktif && setLokasi({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
          () => {},
          { maximumAge: 5 * 60_000 },
        );
      })
      .catch(() => {});
    return () => {
      aktif = false;
    };
  }, []);
  return lokasi;
}
