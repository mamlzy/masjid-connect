import { useQueryClient } from "@tanstack/react-query";

import { orpc, type Outputs } from "@/lib/orpc";

export type QueueKind = Outputs["admin"]["queue"]["summary"][number]["kind"];
export type QueueItem = Outputs["admin"]["queue"]["list"][number];
export type OnHoldAccount = Outputs["admin"]["onHold"]["list"][number];
export type PhotoReport = Outputs["admin"]["reports"]["list"][number];
export type PendingSpeakerPhoto = Outputs["admin"]["speakerPhoto"]["list"][number];

/**
 * After an Admin action: refresh the panel data and all public data that may have changed
 * (status, Discontinued Lectures, restored account fields).
 */
export function useRefreshAfterAction() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all(
      [
        orpc.admin,
        orpc.settings,
        orpc.confirmation,
        orpc.place,
        orpc.map,
        orpc.occurrence,
        orpc.myLectures,
        orpc.search,
        orpc.speaker,
        orpc.share,
      ].map((r) => queryClient.invalidateQueries({ queryKey: r.key() })),
    );
}

/** "baru saja", "5 menit lalu", "3 hari lalu". */
export function timeAgo(iso: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return "baru saja";
  if (minutes < 60) return `${minutes} menit lalu`;
  const time = Math.round(minutes / 60);
  if (time < 24) return `${time} jam lalu`;
  return `${Math.round(time / 24)} hari lalu`;
}
