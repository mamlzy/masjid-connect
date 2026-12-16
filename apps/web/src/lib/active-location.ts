import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CITIES, CITY_IDS, type CityId } from "@workspace/db/cities";
import { useCallback, useEffect, useState } from "react";

import { saveLocal, useLocalValue } from "@/lib/local-storage";
import { orpc } from "@/lib/orpc";
import { distanceMeters } from "@/lib/place";

/**
 * Lokasi aktif Beranda: koordinat browser bila diizinkan, kalau tidak kota pilihan
 * (disimpan di profil untuk Pengguna, localStorage untuk pengunjung).
 */
export type ActiveLocation =
  | { kind: "coordinates"; lat: number; lng: number }
  | { kind: "city"; city: CityId };

/**
 * - `memeriksa`: belum tahu (SSR / sebelum Permissions API menjawab)
 * - `tanya`: browser belum pernah ditanya; minta izin hanya lewat tombol, dengan konteks
 * - `diizinkan` / `ditolak`
 * - `gagal`: diizinkan tetapi posisi tidak didapat, atau browser tanpa geolokasi
 */
export type LocationPermission = "checking" | "prompt" | "granted" | "denied" | "failed";

const CITY_KEY = "mc:city";
const BANNER_KEY = "mc:location-banner-dismissed";

/** Banner panduan lokasi muncul paling sering sekali tiap 14 hari. */
export const LOCATION_BANNER_PAUSE_MS = 14 * 24 * 60 * 60 * 1000;

export function locationBannerVisible(dismissedAt: number | null, now: number): boolean {
  return dismissedAt === null || now - dismissedAt >= LOCATION_BANNER_PAUSE_MS;
}

export function useActiveLocation() {
  const queryClient = useQueryClient();
  const myOccurrences = orpc.profile.me.queryOptions();
  const { data: me } = useQuery(myOccurrences);
  const updateProfile = useMutation(
    orpc.profile.update.mutationOptions({
      onSuccess: (profile) => queryClient.setQueryData(myOccurrences.queryKey, profile),
    }),
  );

  const [permission, setPermission] = useState<LocationPermission>("checking");
  const [coordinates, setCoordinates] = useState<{ lat: number; lng: number } | null>(null);
  /** Pengguna memilih kota sendiri meski lokasi tersedia (berlaku sampai muat ulang). */
  const [manualCity, setManualCity] = useState(false);

  const getPosition = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setPermission("failed");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoordinates({ lat: position.coords.latitude, lng: position.coords.longitude });
        setPermission("granted");
      },
      (error) => setPermission(error.code === error.PERMISSION_DENIED ? "denied" : "failed"),
      { maximumAge: 5 * 60_000, timeout: 15_000 },
    );
  }, []);

  useEffect(() => {
    let active = true;
    const apply = (state: PermissionState) => {
      if (!active) return;
      if (state === "granted") getPosition();
      else setPermission(state === "denied" ? "denied" : "prompt");
    };
    if (!navigator.permissions) {
      // Tanpa Permissions API (browser lama) kita tidak tahu; tawarkan tombol izin.
      queueMicrotask(() => apply("prompt"));
      return () => {
        active = false;
      };
    }
    let status: PermissionStatus | undefined;
    const changed = () => status && apply(status.state);
    navigator.permissions
      .query({ name: "geolocation" })
      .then((s) => {
        status = s;
        s.addEventListener("change", changed);
        apply(s.state);
      })
      .catch(() => apply("prompt"));
    return () => {
      active = false;
      status?.removeEventListener("change", changed);
    };
  }, [getPosition]);

  const localCity = useLocalValue(CITY_KEY);
  const city = me?.city ?? (CITY_IDS.includes(localCity as CityId) ? (localCity as CityId) : null);

  const selectCity = (next: CityId) => {
    setManualCity(true);
    saveLocal(CITY_KEY, next);
    if (me) updateProfile.mutate({ city: next });
  };

  const dismissedAt = Number(useLocalValue(BANNER_KEY)) || null;
  const dismissBanner = (now: number) => saveLocal(BANNER_KEY, String(now));

  const location: ActiveLocation | null =
    coordinates && !(manualCity && city)
      ? { kind: "coordinates", ...coordinates }
      : city
        ? { kind: "city", city }
        : null;

  return {
    permission,
    location,
    city,
    /** Memunculkan permintaan izin lokasi browser (hanya dari tombol), atau kembali ke GPS. */
    requestPermission: () => {
      setManualCity(false);
      getPosition();
    },
    selectCity,
    bannerDismissedAt: dismissedAt,
    dismissBanner,
  };
}

/** "Jakarta" untuk kota pilihan; untuk koordinat, kota pilihan terdekat bila dalam 30 km. */
export function locationName(location: ActiveLocation): string {
  if (location.kind === "city") return CITIES.find((k) => k.id === location.city)!.name;
  const nearest = CITIES.map((k) => ({
    name: k.name,
    distance: distanceMeters(location, { lat: k.center.y, lng: k.center.x }),
  })).toSorted((a, b) => a.distance - b.distance)[0]!;
  return nearest.distance <= 30_000 ? `Sekitar ${nearest.name}` : "Lokasimu saat ini";
}
