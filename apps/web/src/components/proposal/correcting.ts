import type { QueryClient } from "@tanstack/react-query";
import { notFound } from "@tanstack/react-router";

import { useConfirmationSummary } from "@/components/confirmation/confirm-buttons";
import { orpc, type Outputs } from "@/lib/orpc";

type CorrectableKind = "lecture" | "place";
type Status = Outputs["place"]["detail"]["status"];

/**
 * For the loader of an edit page: whether the User corrects their own Proposal there, instead of
 * sending an Edit Proposal. `loadStatus` loads the Lecture or Place; without one the page is
 * not found.
 */
export async function loadCorrecting(
  queryClient: QueryClient,
  { kind, id }: { kind: CorrectableKind; id: string },
  loadStatus: () => Promise<Status>,
): Promise<{ correcting: boolean }> {
  try {
    if ((await loadStatus()) === "verified") return { correcting: false };
    const [summary] = await queryClient.ensureQueryData(
      orpc.confirmation.view.queryOptions({ input: { kind, ids: [id] } }),
    );
    return { correcting: summary?.myProposal ?? false };
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "NOT_FOUND" || code === "BAD_REQUEST") throw notFound();
    throw e;
  }
}

/** The same check as `loadCorrecting`, kept up to date while the page is open. */
export function useCorrecting(kind: CorrectableKind, id: string, status: Status | undefined) {
  const summary = useConfirmationSummary(kind, [id]).get(id);
  return status === "proposed" && summary?.myProposal === true;
}
