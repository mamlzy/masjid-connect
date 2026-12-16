import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CITIES, CITY_IDS, type CityId } from "@workspace/db/cities";
import { useCallback, useEffect, useState } from "react";

import { saveLocal, useLocalValue } from "@/lib/local-storage";
import { orpc } from "@/lib/orpc";
import { distanceMeters } from "@/lib/place";

/**
 * Home's active location: the browser's coordinates when allowed, otherwise the chosen city
 * (stored in the profile for a User, in localStorage for a Visitor).
 */
export type ActiveLocation =
  | { kind: "coordinates"; lat: number; lng: number }
  | { kind: "city"; city: CityId };

/**
 * - `checking`: not known yet (SSR / before the Permissions API answers)
 * - `prompt`: the browser has never asked; ask only from a button, with context
 * - `granted` / `denied`
 * - `failed`: granted but no position came back, or the browser has no geolocation
 */
export type LocationPermission = "checking" | "prompt" | "granted" | "denied" | "failed";

const CITY_KEY = "mc:city";
const BANNER_KEY = "mc:location-banner-dismissed";

/** The location help banner shows at most once every 14 days. */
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
  /** The User picked a city even though location is available (lasts until reload). */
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
      // Without the Permissions API (old browsers) we can't tell; offer the permission button.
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
    /** Shows the browser's location permission prompt (only from a button), or goes back to GPS. */
    requestPermission: () => {
      setManualCity(false);
      getPosition();
    },
    selectCity,
    bannerDismissedAt: dismissedAt,
    dismissBanner,
  };
}

/** "Jakarta" for a chosen city; for coordinates, the nearest selectable city within 30 km. */
export function locationName(location: ActiveLocation): string {
  if (location.kind === "city") return CITIES.find((city) => city.id === location.city)!.name;
  const nearest = CITIES.map((city) => ({
    name: city.name,
    distance: distanceMeters(location, { lat: city.center.y, lng: city.center.x }),
  })).toSorted((a, b) => a.distance - b.distance)[0]!;
  return nearest.distance <= 30_000 ? `Sekitar ${nearest.name}` : "Lokasimu saat ini";
}
