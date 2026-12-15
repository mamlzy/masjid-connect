import { useEffect } from "react";

import { hapusDataPengguna } from "./offline-store";

/**
 * Root-level PWA wiring: registers `/sw.js` (production, or dev with VITE_SW_DEV=true)
 * and deletes offline data of anyone other than the signed-in Pengguna.
 */
export function usePwa(penggunaId: string | undefined) {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (import.meta.env.DEV && import.meta.env.VITE_SW_DEV !== "true") return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((error: unknown) => {
      console.warn("Service worker gagal didaftarkan", error);
    });
  }, []);

  // Only a known session counts: a null session may come from the cached offline shell.
  useEffect(() => {
    if (penggunaId) void hapusDataPengguna(penggunaId);
  }, [penggunaId]);
}
