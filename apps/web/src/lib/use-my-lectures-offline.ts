import { onlineManager, useQuery } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore } from "react";

import { myLecturesView } from "./offline";
import { readMyLectures, clearUserData, type OfflineMyLecturesData } from "./offline-store";
import { orpc } from "./orpc";

/**
 * Decides whether My Lectures shows live data, the stored offline data, or the login prompt
 * (rules in `myLecturesView`), and cleans up stored data once the API says "no session".
 */
export function useMyLecturesOffline() {
  const me = useQuery(orpc.profile.me.queryOptions());
  const online = useSyncExternalStore(onlineManager.subscribe, checkOnline, () => true);
  const [stored, setStored] = useState<OfflineMyLecturesData | null | undefined>(undefined);

  useEffect(() => {
    readMyLectures().then(setStored, () => setStored(null));
  }, []);

  const offline = !online || me.isError || me.failureCount > 0 || me.fetchStatus === "paused";
  const signedOutConfirmed =
    me.isFetchedAfterMount && me.isSuccess && me.data === null && !me.isFetching;
  const view = myLecturesView({ me: me.data, stored, offline, signedOutConfirmed });

  // A null session with stored data may be the cached shell's: ask the API.
  const { refetch } = me;
  const needsCheck = me.data === null && !!stored && !me.isFetchedAfterMount;
  useEffect(() => {
    if (needsCheck) void refetch();
  }, [needsCheck, refetch]);

  useEffect(() => {
    if (view === "signedOut" && stored) {
      clearUserData(null).then(
        () => setStored(null),
        () => setStored(null),
      );
    }
  }, [view, stored]);

  const ownedByMe = stored && me.data && stored.userId === me.data.id ? stored : null;
  return {
    view,
    /** Stored data usable in this view (always the signed-in User's when online). */
    stored: view === "offline" ? stored! : ownedByMe,
    setStored,
  };
}

function checkOnline() {
  return onlineManager.isOnline() && navigator.onLine;
}
