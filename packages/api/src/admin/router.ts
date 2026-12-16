import { ORPCError } from "@orpc/server";
import { lectures } from "@workspace/db";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";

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
import { QueueItemSchema } from "./item.ts";
import { mergeSpeakers } from "./merge-speakers.ts";
import {
  OnHoldAccountSchema,
  listOnHoldAccounts,
  upholdAccount,
  restoreAccount,
} from "./on-hold.ts";
import { QUEUE, QUEUE_KINDS } from "./queue.ts";

/** Batas item per jenis dalam satu daftar antrean. */
const LIST_LIMIT = 50;

const QueueKindSchema = z.enum(QUEUE_KINDS);

/** Tab antrean: setiap jenis Usulan dengan jumlah yang menunggu keputusan. */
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

/** Usulan satu jenis yang menunggu keputusan, terlama dulu. */
const list = adminOnly
  .input(z.object({ kind: QueueKindSchema }))
  .output(z.array(QueueItemSchema))
  .handler(({ input, context }) => QUEUE[input.kind].list(context.db, LIST_LIMIT));

/** Setujui (→ Terverifikasi) atau tolak (→ Ditolak) satu Usulan secara langsung. */
const decide = adminOnly
  .input(z.object({ kind: QueueKindSchema, id: z.uuid(), decision: z.enum(["approve", "reject"]) }))
  .output(z.object({ status: z.enum(["verified", "rejected"]) }))
  .handler(async ({ input, context }) => {
    await context.db.transaction((tx) => QUEUE[input.kind].decide(tx, input.id, input.decision));
    return { status: input.decision === "approve" ? "verified" : "rejected" };
  });

/**
 * Tetapkan Kajian (Usulan atau Terverifikasi) menjadi Berhenti secara langsung. Kajian
 * Berhenti hilang dari peta dan semua daftar publik (KAJIAN_TAMPIL).
 */
const discontinue = adminOnly
  .input(z.object({ id: z.uuid() }))
  .output(z.object({ status: z.literal("discontinued") }))
  .handler(async ({ input, context }) => {
    const [row] = await context.db
      .update(lectures)
      .set({ status: "discontinued" })
      .where(and(eq(lectures.id, input.id), inArray(lectures.status, ["proposed", "verified"])))
      .returning({ id: lectures.id });
    if (!row) throw new ORPCError("NOT_FOUND", { message: "Kajian tidak ditemukan" });
    return { status: "discontinued" as const };
  });

/** Akun Ditahan untuk ditinjau: yang belum ditinjau dulu. */
const listOnHold = adminOnly
  .output(z.array(OnHoldAccountSchema))
  .handler(({ context }) => listOnHoldAccounts(context.db));

const AccountInput = z.object({ userId: z.string().min(1) });

/** Pulihkan akun Ditahan: Usulan dan Konfirmasinya tampil dan dihitung lagi. */
const restore = adminOnly
  .input(AccountInput)
  .output(z.object({ onHold: z.literal(false) }))
  .handler(async ({ input, context }) => {
    await context.db.transaction((tx) => restoreAccount(tx, input.userId));
    return { onHold: false as const };
  });

/** Pertahankan status Ditahan setelah ditinjau. */
const uphold = adminOnly
  .input(AccountInput)
  .output(z.object({ onHold: z.literal(true) }))
  .handler(async ({ input, context }) => {
    await context.db.transaction((tx) => upholdAccount(tx, input.userId));
    return { onHold: true as const };
  });

/** Foto Jamaah yang dilaporkan dan belum ditinjau. */
const listReports = adminOnly
  .output(z.array(PhotoReportSchema))
  .handler(({ context }) => listPhotoReports(context.db, context.photoStorage, LIST_LIMIT));

const PhotoInput = z.object({ photoId: z.uuid() });

/** Hapus foto yang dilaporkan. Pengunggah yang fotonya sering dihapus menjadi Ditahan. */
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

/** Abaikan Laporan sebuah foto: foto tetap tampil. */
const dismissPhoto = adminOnly
  .input(PhotoInput)
  .output(z.object({ status: z.literal("visible") }))
  .handler(async ({ input, context }) => {
    await context.db.transaction((tx) => dismissReport(tx, input.photoId, context.clock.now()));
    return { status: "visible" as const };
  });

/** Foto Pemateri usulan Pengguna yang menunggu persetujuan, terlama dulu. */
const listPendingSpeakerPhotos = adminOnly
  .output(z.array(PendingSpeakerPhotoSchema))
  .handler(({ context }) => listSpeakerPhotos(context.db, context.photoStorage, LIST_LIMIT));

/** Setujui (langsung tampil di profil Pemateri) atau tolak foto Pemateri. */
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
 * Gabungkan Pemateri dobel (misal "UAH" ke "Adi Hidayat"): Kajian, alias, dan pengikut
 * pindah ke tujuan, dan sumber tidak tampil lagi.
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
  speakers: { merge },
  onHold: { list: listOnHold, restore, uphold },
  report: { list: listReports, remove: removePhoto, dismiss: dismissPhoto },
  speakerPhoto: { list: listPendingSpeakerPhotos, decide: decidePhoto },
};
