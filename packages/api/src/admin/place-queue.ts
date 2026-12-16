import { places } from "@workspace/db";
import { PLACE_KIND_LABEL } from "@workspace/db/label";
import { and, asc, count, eq } from "drizzle-orm";

import { countConfirmations, setStatus } from "../confirmation/verification.ts";
import { VISIBLE_PLACE } from "../visibility.ts";
import { proposalKey, loadProposers, type QueueKind } from "./item.ts";

/** Publicly visible Proposed Places (dropped pins), so not from an On Hold account. */
const PENDING = and(eq(places.status, "proposed"), VISIBLE_PLACE);

export const placeQueue: QueueKind = {
  label: "Tempat",

  async count(db) {
    const [r] = await db.select({ n: count() }).from(places).where(PENDING);
    return r?.n ?? 0;
  },

  async list(db, limit) {
    const rows = await db
      .select()
      .from(places)
      .where(PENDING)
      .orderBy(asc(places.createdAt), asc(places.id))
      .limit(limit);
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const confirmation = await countConfirmations(db, "place", ids);
    const proposer = await loadProposers(
      db,
      rows.map((r) => r.proposerId),
    );

    return rows.map((t) => ({
      id: t.id,
      title: t.name,
      subtitle: PLACE_KIND_LABEL[t.kind],
      details: [
        ...(t.address ? [{ label: "Patokan", value: t.address }] : []),
        { label: "Koordinat", value: `${t.location.y.toFixed(6)}, ${t.location.x.toFixed(6)}` },
        { label: "Zona waktu", value: t.timeZone },
      ],
      link: { label: "Lihat Tempat", href: `/tempat/${t.id}` },
      proposer: (t.proposerId && proposer.get(t.proposerId)) || null,
      confirmation: confirmation.get(t.id)!,
      createdAt: t.createdAt.toISOString(),
    }));
  },

  /** Through `setStatus`, so Rejected also counts toward On Hold. */
  async decide(tx, id, decision) {
    const target = await proposalKey(tx, places, id);
    await setStatus(tx, "place", target, decision === "approve" ? "verified" : "rejected");
  },
};
