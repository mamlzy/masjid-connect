import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CITY_SHORTCUTS, type City } from "@workspace/db/cities";
import { useCallback, useEffect, useState } from "react";

import { nearestCity, shortCityName, useCityList } from "@/lib/cities";
import { saveLocal, useLocalValue } from "@/lib/local-storage";
import { orpc } from "@/lib/orpc";

/**
 * Home's active location: the browser's coordinates when allowed, otherwise the chosen city
 * (stored in the profile for a User, in localStorage for a Visitor).
 */
export type ActiveLocation =
  | { kind: "coordinates"; lat: number; lng: number }
  | { kind: "city"; city: string };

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

const isShortcut = (id: string) => CITY_SHORTCUTS.some((city) => city.id === id);

/**
 * Id of the chosen city: from the profile for a User, else the one saved in this browser.
 * A saved id is trusted until the list has loaded, then dropped if the list doesn't have it.
 */
function useChosenCity(cities: readonly City[] | undefined): string | null {
  const { data: me } = useQuery(orpc.profile.me.queryOptions());
  const saved = useLocalValue(CITY_KEY);
  const id = me?.city ?? saved;
  if (!id || isShortcut(id) || !cities) return id;
  return cities.some((city) => city.id === id) ? id : null;
}

/** Centre of the chosen city, or null. Loads the city list only for a city that needs it. */
export function useChosenCityCenter(): { lat: number; lng: number } | null {
  const id = useChosenCity(undefined);
  const shortcut = CITY_SHORTCUTS.find((city) => city.id === id);
  const cities = useCityList(id !== null && !shortcut);
  const city = shortcut ?? cities?.find((option) => option.id === id);
  return city ? { lat: city.center.y, lng: city.center.x } : null;
}

export function useActiveLocation() {
  const cities = useCityList();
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

  const city = useChosenCity(cities);

  const selectCity = (next: string) => {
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
    /** Name for the header, or null while there is no location. */
    name: location && locationName(location, cities),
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

/** "Jakarta" for a chosen city; for coordinates, the nearest kabupaten/kota. */
function locationName(location: ActiveLocation, cities: readonly City[] | undefined): string {
  if (location.kind === "city") {
    const shortcut = CITY_SHORTCUTS.find((city) => city.id === location.city);
    if (shortcut) return shortcut.name;
    const city = cities?.find((option) => option.id === location.city);
    return city && cities ? shortCityName(city, cities) : "Kota pilihanmu";
  }
  const nearest = cities && nearestCity(cities, location);
  return nearest ? `Sekitar ${shortCityName(nearest, cities)}` : "Lokasimu saat ini";
}
