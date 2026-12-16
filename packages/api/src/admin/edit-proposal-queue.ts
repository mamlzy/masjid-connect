import { editProposals } from "@workspace/db";
import { and, asc, count, eq } from "drizzle-orm";

import { countConfirmations, setStatus } from "../confirmation/verification.ts";
import { summarizeEditProposal } from "../edit-proposal/summary.ts";
import { VISIBLE_EDIT_PROPOSAL } from "../edit-proposal/visibility.ts";
import { proposalKey, loadProposers, type QueueKind } from "./item.ts";

/** Publicly visible Edit Proposals: not from an On Hold account, and their Lecture/Place is visible. */
const PENDING = and(eq(editProposals.status, "proposed"), VISIBLE_EDIT_PROPOSAL);

const empty = (s: string | null) => s ?? "(kosong)";

export const editProposalQueue: QueueKind = {
  label: "Usulan Edit",

  async count(db) {
    const [r] = await db.select({ n: count() }).from(editProposals).where(PENDING);
    return r?.n ?? 0;
  },

  async list(db, limit) {
    const rows = await db
      .select()
      .from(editProposals)
      .where(PENDING)
      .orderBy(asc(editProposals.createdAt), asc(editProposals.id))
      .limit(limit);
    if (!rows.length) return [];
    const summary = await summarizeEditProposal(db, rows);
    const confirmation = await countConfirmations(
      db,
      "edit_proposal",
      rows.map((r) => r.id),
    );
    const proposer = await loadProposers(
      db,
      rows.map((r) => r.proposerId),
    );

    return rows.flatMap((r) => {
      const u = summary.get(r.id);
      if (!u) return [];
      const lecture = u.target.kind === "lecture";
      const action = u.discontinue ? "Berhenti" : lecture ? "Edit Kajian" : "Edit Tempat";
      return [
        {
          id: r.id,
          title: `${action} · ${u.targetName}`,
          subtitle: lecture ? u.place.name : null,
          details: u.discontinue
            ? [{ label: "Usulan", value: "Kajian ini sudah tidak diadakan lagi" }]
            : u.detailList.map((x) => ({
                label: x.label,
                value: `${empty(x.old)} → ${empty(x.new)}`,
              })),
          link: lecture
            ? { label: "Lihat Kajian", href: `/kajian/${u.target.id}` }
            : { label: "Lihat Tempat", href: `/tempat/${u.target.id}` },
          proposer: (r.proposerId && proposer.get(r.proposerId)) || null,
          confirmation: confirmation.get(r.id)!,
          createdAt: r.createdAt.toISOString(),
        },
      ];
    });
  },

  /** Through `setStatus`: Verified applies the edit, Rejected counts toward On Hold. */
  async decide(tx, id, decision) {
    const target = await proposalKey(tx, editProposals, id);
    await setStatus(tx, "edit_proposal", target, decision === "approve" ? "verified" : "rejected");
  },
};
