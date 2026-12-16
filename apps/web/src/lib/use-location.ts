import { zoneFromIana, type TimeZone } from "@workspace/schedule";
import { useEffect, useState, useSyncExternalStore } from "react";

const unchanged = () => () => {};

/**
 * Zona waktu Indonesia perangkat pengunjung, atau null (di server, atau di luar
 * Indonesia: tampilkan jam Tempat saja).
 */
export function useVisitorZone(): TimeZone | null {
  return useSyncExternalStore(
    unchanged,
    () => zoneFromIana(Intl.DateTimeFormat().resolvedOptions().timeZone),
    () => null,
  );
}

type Coordinates = { lat: number; lng: number };

/**
 * Lokasi pengunjung, hanya bila izin lokasi sudah diberikan sebelumnya. Hook ini tidak
 * pernah memunculkan permintaan izin; itu tugas Beranda.
 */
export function useVisitorLocation(): Coordinates | null {
  const [location, setLocation] = useState<Coordinates | null>(null);
  useEffect(() => {
    let active = true;
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((permission) => {
        if (permission.state !== "granted" || !active) return;
        navigator.geolocation.getCurrentPosition(
          (position) =>
            active &&
            setLocation({ lat: position.coords.latitude, lng: position.coords.longitude }),
          () => {},
          { maximumAge: 5 * 60_000 },
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  return location;
}
