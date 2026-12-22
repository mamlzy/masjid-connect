import { useQueryClient } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc";

/** Refresh everything that may show a Proposal, after its status or content changed. */
export function useRefreshProposals() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all(
      [
        orpc.confirmation,
        orpc.place,
        orpc.map,
        orpc.occurrence,
        orpc.myLectures,
        orpc.search,
        orpc.speaker,
        orpc.share,
        orpc.editProposal,
      ].map((r) => queryClient.invalidateQueries({ queryKey: r.key() })),
    );
}
