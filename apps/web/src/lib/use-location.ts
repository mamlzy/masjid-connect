import { zoneFromIana, type TimeZone } from "@workspace/schedule";
import { useEffect, useState, useSyncExternalStore } from "react";

const unchanged = () => () => {};

/**
 * The Visitor's device Indonesian time zone, or null (on the server, or outside
 * Indonesia: show only the Place's time).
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
 * The Visitor's location, only when location permission was granted before. This hook
 * never shows the permission prompt; that is Home's job.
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
