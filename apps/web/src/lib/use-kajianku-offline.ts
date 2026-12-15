import { onlineManager, useQuery } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore } from "react";

import { kajiankuView } from "./offline";
import { bacaKajianku, hapusDataPengguna, type DataOfflineKajianku } from "./offline-store";
import { orpc } from "./orpc";

/**
 * Decides whether Kajianku shows live data, the stored offline data, or the login prompt
 * (rules in `kajiankuView`), and cleans up stored data once the API says "no session".
 */
export function useKajiankuOffline() {
  const saya = useQuery(orpc.profil.saya.queryOptions());
  const online = useSyncExternalStore(onlineManager.subscribe, cekOnline, () => true);
  const [stored, setStored] = useState<DataOfflineKajianku | null | undefined>(undefined);

  useEffect(() => {
    bacaKajianku().then(setStored, () => setStored(null));
  }, []);

  const offline = !online || saya.isError || saya.failureCount > 0 || saya.fetchStatus === "paused";
  const signedOutConfirmed =
    saya.isFetchedAfterMount && saya.isSuccess && saya.data === null && !saya.isFetching;
  const view = kajiankuView({ saya: saya.data, stored, offline, signedOutConfirmed });

  // A null session with stored data may be the cached shell's: ask the API.
  const { refetch } = saya;
  const perluCek = saya.data === null && !!stored && !saya.isFetchedAfterMount;
  useEffect(() => {
    if (perluCek) void refetch();
  }, [perluCek, refetch]);

  useEffect(() => {
    if (view === "signedOut" && stored) {
      hapusDataPengguna(null).then(
        () => setStored(null),
        () => setStored(null),
      );
    }
  }, [view, stored]);

  const milikSaya = stored && saya.data && stored.penggunaId === saya.data.id ? stored : null;
  return {
    view,
    /** Stored data usable in this view (always the signed-in Pengguna's when online). */
    stored: view === "offline" ? stored! : milikSaya,
    setStored,
  };
}

function cekOnline() {
  return onlineManager.isOnline() && navigator.onLine;
}
