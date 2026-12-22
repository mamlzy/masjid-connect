import { ORPCError } from "@orpc/server";
import { z } from "zod";

import { discontinueLecture } from "../lecture/discontinue.ts";
import {
  dismissReport,
  listPhotoReports,
  removeReportedPhoto,
  PhotoReportSchema,
} from "../photo/reports.ts";
import {
  listSpeakerPhotos,
  PendingSpeakerPhotoSchema,
  decideSpeakerPhoto,
} from "../photo/speaker-photos.ts";
import { adminOnly } from "../procedures.ts";
import { CORRECTABLE_KINDS, requireSeenRevision, RevisionSchema } from "../proposal/revision.ts";
import { lockProposal, QueueItemSchema } from "./item.ts";
import { mergeSpeakers } from "./merge-speakers.ts";
import {
  OnHoldAccountSchema,
  listOnHoldAccounts,
  upholdAccount,
  restoreAccount,
} from "./on-hold.ts";
import { QUEUE, QUEUE_KINDS } from "./queue.ts";

/** Item limit per kind in one queue list. */
const LIST_LIMIT = 50;

const QueueKindSchema = z.enum(QUEUE_KINDS);

/** Queue tabs: every Proposal kind with the number awaiting a decision. */
const summary = adminOnly
  .output(z.array(z.object({ kind: QueueKindSchema, label: z.string(), count: z.number() })))
  .handler(async ({ context }) =>
    Promise.all(
      QUEUE_KINDS.map(async (kind) => ({
        kind,
        label: QUEUE[kind].label,
        count: await QUEUE[kind].count(context.db),
      })),
    ),
  );

/** Proposals of one kind awaiting a decision, oldest first. */
const list = adminOnly
  .input(z.object({ kind: QueueKindSchema }))
  .output(z.array(QueueItemSchema))
  .handler(({ input, context }) => QUEUE[input.kind].list(context.db, LIST_LIMIT));

const DecideInput = z.object({ id: z.uuid(), decision: z.enum(["approve", "reject"]) });

/**
 * Approve (→ Verified) or reject (→ Rejected) one Proposal directly. For a Lecture or Place,
 * `revision` is the queue item's; CONFLICT if its proposer corrected it since.
 */
const decide = adminOnly
  .input(
    z.discriminatedUnion("kind", [
      DecideInput.extend({ kind: z.enum(CORRECTABLE_KINDS), revision: RevisionSchema }),
      DecideInput.extend({ kind: QueueKindSchema.exclude(CORRECTABLE_KINDS) }),
    ]),
  )
  .output(z.object({ status: z.enum(["verified", "rejected"]) }))
  .handler(async ({ input, context }) => {
    await context.db.transaction(async (tx) => {
      const target = await lockProposal(tx, QUEUE[input.kind].table, input.id);
      if ("revision" in input) await requireSeenRevision(tx, input, "putuskan");
      await QUEUE[input.kind].decide(tx, target, input.decision);
    });
    return { status: input.decision === "approve" ? "verified" : "rejected" };
  });

/**
 * Marks a Lecture (Proposed or Verified) as Discontinued directly. Discontinued Lectures
 * disappear from the map and every public list (VISIBLE_LECTURE). Followers are told.
 */
const discontinue = adminOnly
  .input(z.object({ id: z.uuid() }))
  .output(z.object({ status: z.literal("discontinued") }))
  .handler(async ({ input, context }) => {
    const done = await context.db.transaction((tx) =>
      discontinueLecture(tx, input.id, context.user.id),
    );
    if (!done) throw new ORPCError("NOT_FOUND", { message: "Kajian tidak ditemukan" });
    return { status: "discontinued" as const };
  });

/** On Hold accounts to review: unreviewed first. */
const listOnHold = adminOnly
  .output(z.array(OnHoldAccountSchema))
  .handler(({ context }) => listOnHoldAccounts(context.db));

const AccountInput = z.object({ userId: z.string().min(1) });

/** Restores an On Hold account: its Proposals and Confirmations are shown and counted again. */
const restore = adminOnly
  .input(AccountInput)
  .output(z.object({ onHold: z.literal(false) }))
  .handler(async ({ input, context }) => {
    await context.db.transaction((tx) => restoreAccount(tx, input.userId));
    return { onHold: false as const };
  });

/** Upholds On Hold status after review. */
const uphold = adminOnly
  .input(AccountInput)
  .output(z.object({ onHold: z.literal(true) }))
  .handler(async ({ input, context }) => {
    await context.db.transaction((tx) => upholdAccount(tx, input.userId));
    return { onHold: true as const };
  });

/** Reported Community Photos that have not been reviewed. */
const listReports = adminOnly
  .output(z.array(PhotoReportSchema))
  .handler(({ context }) => listPhotoReports(context.db, context.photoStorage, LIST_LIMIT));

const PhotoInput = z.object({ photoId: z.uuid() });

/** Removes a reported photo. Uploaders whose photos are removed repeatedly go On Hold. */
const removePhoto = adminOnly
  .input(PhotoInput)
  .output(z.object({ status: z.literal("removed") }))
  .handler(async ({ input, context }) => {
    const { key } = await context.db.transaction((tx) =>
      removeReportedPhoto(tx, input.photoId, context.clock.now()),
    );
    await context.photoStorage.delete(key);
    return { status: "removed" as const };
  });

/** Dismisses a photo's Reports: the photo stays visible. */
const dismissPhoto = adminOnly
  .input(PhotoInput)
  .output(z.object({ status: z.literal("visible") }))
  .handler(async ({ input, context }) => {
    await context.db.transaction((tx) => dismissReport(tx, input.photoId, context.clock.now()));
    return { status: "visible" as const };
  });

/** User-submitted Speaker photos awaiting approval, oldest first. */
const listPendingSpeakerPhotos = adminOnly
  .output(z.array(PendingSpeakerPhotoSchema))
  .handler(({ context }) => listSpeakerPhotos(context.db, context.photoStorage, LIST_LIMIT));

/** Approves (shown on the Speaker profile right away) or rejects a Speaker photo. */
const decidePhoto = adminOnly
  .input(z.object({ id: z.uuid(), decision: z.enum(["approve", "reject"]) }))
  .output(z.object({ status: z.enum(["approved", "rejected"]) }))
  .handler(async ({ input, context }) => {
    const { drop } = await context.db.transaction((tx) =>
      decideSpeakerPhoto(tx, input.id, input.decision, context.clock.now()),
    );
    if (drop) await context.photoStorage.delete(drop);
    return { status: input.decision === "approve" ? "approved" : "rejected" };
  });

/**
 * Merges duplicate Speakers (e.g. "UAH" into "Adi Hidayat"): Lectures, aliases and followers
 * move to the target, and the source is no longer shown.
 */
const merge = adminOnly
  .input(z.object({ sourceId: z.uuid(), targetId: z.uuid() }))
  .output(z.object({ id: z.uuid() }))
  .handler(async ({ input, context }) => {
    const { drop } = await context.db.transaction((tx) =>
      mergeSpeakers(tx, input.sourceId, input.targetId, context.clock.now()),
    );
    for (const key of drop) await context.photoStorage.delete(key);
    return { id: input.targetId };
  });

export const adminRouter = {
  queue: { summary, list, decide },
  lecture: { discontinue },
  speaker: { merge },
  onHold: { list: listOnHold, restore, uphold },
  report: { list: listReports, remove: removePhoto, dismiss: dismissPhoto },
  speakerPhoto: { list: listPendingSpeakerPhotos, decide: decidePhoto },
};
