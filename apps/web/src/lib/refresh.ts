import { useQueryClient } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc";

/**
 * The proposer corrected this data after it was loaded, so the server refused a Confirmation or
 * Admin decision on it: show the new content together with the error message.
 */
export const isContentChanged = (error: unknown) =>
  (error as { data?: { contentChanged?: boolean } } | null)?.data?.contentChanged === true;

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
