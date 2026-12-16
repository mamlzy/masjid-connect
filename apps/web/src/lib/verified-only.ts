import { saveLocal, useLocalValue } from "@/lib/local-storage";

const STORAGE_KEY = "mc:verified-only";

/**
 * The "verified only" choice for the Map and the Home list, remembered on the device
 * and shared by both tabs.
 */
export function useVerifiedOnly() {
  const active = useLocalValue(STORAGE_KEY) === "1";
  return [active, (value: boolean) => saveLocal(STORAGE_KEY, value ? "1" : null)] as const;
}
