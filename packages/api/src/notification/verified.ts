import { lectures, exceptions, places, editProposals, type Tx } from "@workspace/db";
import { EXCEPTION_KIND_LABEL } from "@workspace/db/label";
import { eq } from "drizzle-orm";

import type { TargetKind } from "../confirmation/target.ts";
import { enqueue } from "./queue.ts";

/** The proposal's name for the notification body, and its target page, per Confirmation target kind. */
const PROPOSALS: Record<
  TargetKind,
  (tx: Tx, id: string) => Promise<{ name: string; url: string }>
> = {
  async lecture(tx, id) {
    const [k] = await tx
      .select({ title: lectures.title })
      .from(lectures)
      .where(eq(lectures.id, id));
    return { name: `Kajian “${k!.title}”`, url: `/kajian/${id}` };
  },
  async place(tx, id) {
    const [t] = await tx.select({ name: places.name }).from(places).where(eq(places.id, id));
    return { name: `Tempat “${t!.name}”`, url: `/tempat/${id}` };
  },
  async exception(tx, id) {
    const [p] = await tx
      .select({ kind: exceptions.kind, lectureId: lectures.id, title: lectures.title })
      .from(exceptions)
      .innerJoin(lectures, eq(exceptions.lectureId, lectures.id))
      .where(eq(exceptions.id, id));
    return {
      name: `Perubahan “${EXCEPTION_KIND_LABEL[p!.kind]} · ${p!.title}”`,
      url: `/kajian/${p!.lectureId}`,
    };
  },
  async edit_proposal(tx, id) {
    const [u] = await tx
      .select({
        lectureId: editProposals.lectureId,
        placeId: editProposals.placeId,
        title: lectures.title,
        placeName: places.name,
      })
      .from(editProposals)
      .leftJoin(lectures, eq(editProposals.lectureId, lectures.id))
      .leftJoin(places, eq(editProposals.placeId, places.id))
      .where(eq(editProposals.id, id));
    return u!.lectureId
      ? { name: `Usulan Edit Kajian “${u!.title}”`, url: `/kajian/${u!.lectureId}` }
      : { name: `Usulan Edit Tempat “${u!.placeName}”`, url: `/tempat/${u!.placeId}` };
  },
};

/** Queues the "Usulanmu Terverifikasi" notification for the proposer. Called from `setStatus`. */
export async function announceVerified(
  tx: Tx,
  kind: TargetKind,
  target: { id: string; proposerId: string | null },
): Promise<void> {
  if (!target.proposerId) return;
  const { name, url } = await PROPOSALS[kind](tx, target.id);
  await enqueue(tx, [
    {
      userId: target.proposerId,
      kind: "verified",
      key: `verified:${kind}:${target.id}`,
      title: "Usulanmu Terverifikasi",
      content: `${name} kini Terverifikasi. Terima kasih atas kontribusimu!`,
      url,
    },
  ]);
}
