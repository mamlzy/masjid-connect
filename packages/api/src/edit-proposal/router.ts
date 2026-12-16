import { ORPCError } from "@orpc/server";
import {
  lectures,
  lectureSpeakers,
  speakers,
  places,
  editProposals,
  type ProposedChanges,
  type LectureChanges,
  type PlaceChanges,
  type Tx,
} from "@workspace/db";
import { genderFromHonorific } from "@workspace/db/honorifics";
import { localDate } from "@workspace/schedule";
import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";

import { NewSpeakerSchema, prepareSpeakers, LectureProposalSchema } from "../lecture/router.ts";
import { FacilitySchema } from "../place/router.ts";
import { requireLogin, publicProcedure } from "../procedures.ts";
import { useProposalQuota } from "../proposal/quota.ts";
import { timeZoneFromCoordinates } from "../time-zone.ts";
import {
  VISIBLE_LECTURE_AND_PLACE,
  VISIBLE_PLACE,
  VISIBLE_OR_MERGED_SPEAKER,
} from "../visibility.ts";
import { EditProposalDetailsSchema, summarizeEditProposal } from "./summary.ts";
import { VISIBLE_EDIT_PROPOSAL } from "./visibility.ts";

const EditProposalResultSchema = z.discriminatedUnion("result", [
  z.object({ result: z.literal("created"), editProposal: z.object({ id: z.uuid() }) }),
  /** Usulan Edit yang sama sudah menunggu; tidak ada yang disimpan. Tawarkan Konfirmasi. */
  z.object({ result: z.literal("already_exists"), editProposal: z.object({ id: z.uuid() }) }),
]);

/** Teks opsional; string kosong berarti dikosongkan (null). */
const allowedText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .transform((s) => s || null);

export const LectureEditProposalSchema = z.object({
  lectureId: z.uuid(),
  /** Kajian ini sudah tidak diadakan lagi (→ Berhenti). Tidak bisa digabung dengan kolom lain. */
  discontinue: z.literal(true).optional(),
  pattern: LectureProposalSchema.shape.pattern.optional(),
  timing: LectureProposalSchema.shape.timing.optional(),
  title: LectureProposalSchema.shape.title.optional(),
  topic: allowedText(200, "Tema terlalu panjang").optional(),
  audience: z.enum(["general", "women", "men"]).optional(),
  /** Pemateri tetap pengganti (seluruh daftar, urut). */
  speakers: z
    .array(z.union([z.object({ id: z.uuid() }), z.object({ new: NewSpeakerSchema })]))
    .max(10, "Maksimal 10 Pemateri")
    .optional(),
});

export const PlaceEditProposalSchema = z.object({
  placeId: z.uuid(),
  name: z.string().trim().min(1, "Nama wajib diisi").max(120, "Nama terlalu panjang").optional(),
  kind: z.enum(["mosque", "musalla", "building", "open_space"]).optional(),
  /** Alamat atau patokan; string kosong = dikosongkan. */
  address: allowedText(200, "Patokan terlalu panjang").optional(),
  location: z
    .object({
      lat: z.number().min(-90, "Posisi tidak valid").max(90, "Posisi tidak valid"),
      lng: z.number().min(-180, "Posisi tidak valid").max(180, "Posisi tidak valid"),
    })
    .optional(),
  facilities: z
    .array(FacilitySchema)
    .transform((f) => [...new Set(f)].toSorted())
    .optional(),
});

const UNCHANGED = "Tidak ada yang berubah dari data sekarang";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Data yang hanya boleh diedit bila sudah Terverifikasi (GLOSSARY: Usulan Edit). */
function requireVerified(status: string) {
  if (status !== "verified") {
    throw new ORPCError("BAD_REQUEST", {
      message: "Usulan Edit hanya untuk data yang sudah Terverifikasi. Beri Konfirmasi saja.",
    });
  }
}

/**
 * Usulkan perubahan permanen pada Kajian Terverifikasi (pindah hari, ganti jam, ganti
 * Pemateri tetap, ubah tema/audiens), atau nyatakan Kajian sudah tidak ada (`berhenti`).
 * Data lama tetap berlaku sampai Usulan Edit ini Terverifikasi. Memakai jatah Usulan harian.
 */
const proposeLecture = requireLogin
  .input(LectureEditProposalSchema)
  .output(EditProposalResultSchema)
  .handler(async ({ input, context }) => {
    const now = context.clock.now();
    const proposerId = context.user.id;
    const { lectureId, discontinue, ...column } = input;
    const hasColumn = Object.values(column).some((v) => v !== undefined);
    if (discontinue && hasColumn) {
      throw new ORPCError("BAD_REQUEST", {
        message: "Usulan berhenti tidak bisa digabung dengan perubahan lain",
      });
    }
    for (const p of input.speakers ?? []) {
      if ("new" in p && !genderFromHonorific(p.new.honorific) && !p.new.gender) {
        throw new ORPCError("BAD_REQUEST", { message: `Pilih gender untuk ${p.new.name}` });
      }
    }

    return context.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ lecture: lectures, zone: places.timeZone })
        .from(lectures)
        .innerJoin(places, eq(lectures.placeId, places.id))
        .where(and(eq(lectures.id, lectureId), VISIBLE_LECTURE_AND_PLACE));
      if (!row) throw new ORPCError("NOT_FOUND", { message: "Kajian tidak ditemukan" });
      const k = row.lecture;
      requireVerified(k.status);

      let changes: LectureChanges;
      const newSpeaker = (column.speakers ?? []).filter((p) => "new" in p).length;
      if (discontinue) {
        changes = { discontinue: true };
      } else {
        if (column.pattern?.kind === "one_off" && column.pattern.date < localDate(now, row.zone)) {
          throw new ORPCError("BAD_REQUEST", { message: "Tanggal sudah lewat" });
        }
        const currentSpeakers = (
          await tx
            .select({ id: lectureSpeakers.speakerId })
            .from(lectureSpeakers)
            .where(eq(lectureSpeakers.lectureId, k.id))
            .orderBy(asc(lectureSpeakers.position))
        ).map((r) => r.id);
        const existingSpeakers = newSpeaker
          ? null
          : await existingSpeakerIds(tx, (column.speakers ?? []) as { id: string }[]);
        // Urutan kunci tetap, supaya Usulan Edit yang sama bisa dikenali.
        changes = {
          ...(column.pattern && !same(column.pattern, k.pattern) && { pattern: column.pattern }),
          ...(column.timing && !same(column.timing, k.timing) && { timing: column.timing }),
          ...(column.title !== undefined && column.title !== k.title && { title: column.title }),
          ...(column.topic !== undefined && column.topic !== k.topic && { topic: column.topic }),
          ...(column.audience && column.audience !== k.audience && { audience: column.audience }),
          ...(column.speakers &&
            (existingSpeakers === null || !same(existingSpeakers, currentSpeakers)) && {
              speakerIds: existingSpeakers ?? [],
            }),
        };
        if (!Object.keys(changes).length) {
          throw new ORPCError("BAD_REQUEST", { message: UNCHANGED });
        }
      }

      if (!newSpeaker) {
        const exists = await findSameProposal(tx, eq(editProposals.lectureId, k.id), changes);
        if (exists) return { result: "already_exists" as const, editProposal: { id: exists } };
      }
      await useProposalQuota(tx, context.user, now, 1 + newSpeaker);
      if (!discontinue && newSpeaker && "speakerIds" in changes) {
        changes.speakerIds = await prepareSpeakers(tx, column.speakers!, { proposerId, now });
      }
      const id = await save(tx, {
        lectureId: k.id,
        changes,
        proposerId,
        createdAt: now,
      });
      return { result: "created" as const, editProposal: { id } };
    });
  });

/**
 * Usulkan koreksi Tempat Terverifikasi: nama, jenis, posisi, patokan, atau fasilitas.
 * Untuk Tempat dari OSM, kolom yang dikoreksi tidak ditimpa impor ulang setelah Terverifikasi.
 */
const proposePlace = requireLogin
  .input(PlaceEditProposalSchema)
  .output(EditProposalResultSchema)
  .handler(async ({ input, context }) => {
    const now = context.clock.now();
    const { placeId, ...column } = input;
    if (column.location && !timeZoneFromCoordinates(column.location.lat, column.location.lng)) {
      throw new ORPCError("BAD_REQUEST", { message: "Titik ini di luar wilayah Indonesia" });
    }

    return context.db.transaction(async (tx) => {
      const [t] = await tx
        .select()
        .from(places)
        .where(and(eq(places.id, placeId), VISIBLE_PLACE));
      if (!t) throw new ORPCError("NOT_FOUND", { message: "Tempat tidak ditemukan" });
      requireVerified(t.status);

      const move =
        column.location &&
        (Math.abs(column.location.lat - t.location.y) > 1e-7 ||
          Math.abs(column.location.lng - t.location.x) > 1e-7);
      const changes: PlaceChanges = {
        ...(column.name !== undefined && column.name !== t.name && { name: column.name }),
        ...(column.kind && column.kind !== t.kind && { kind: column.kind }),
        ...(column.address !== undefined &&
          column.address !== t.address && { address: column.address }),
        ...(move && { location: { lng: column.location!.lng, lat: column.location!.lat } }),
        ...(column.facilities &&
          !same(column.facilities, t.facilities.toSorted()) && { facilities: column.facilities }),
      };
      if (!Object.keys(changes).length) {
        throw new ORPCError("BAD_REQUEST", { message: UNCHANGED });
      }

      const exists = await findSameProposal(tx, eq(editProposals.placeId, t.id), changes);
      if (exists) return { result: "already_exists" as const, editProposal: { id: exists } };
      await useProposalQuota(tx, context.user, now, 1);
      const id = await save(tx, {
        placeId: t.id,
        changes,
        proposerId: context.user.id,
        createdAt: now,
      });
      return { result: "created" as const, editProposal: { id } };
    });
  });

/** Id Pemateri yang sudah ada (hasil penggabungan diikuti), urut; BAD_REQUEST bila tidak ditemukan. */
async function existingSpeakerIds(tx: Tx, list: { id: string }[]): Promise<string[]> {
  if (!list.length) return [];
  const exists = await tx
    .select({ id: speakers.id, mergedIntoId: speakers.mergedIntoId })
    .from(speakers)
    .where(
      and(
        inArray(
          speakers.id,
          list.map((p) => p.id),
        ),
        VISIBLE_OR_MERGED_SPEAKER,
      ),
    );
  const target = new Map(exists.map((p) => [p.id, p.mergedIntoId ?? p.id]));
  return [
    ...new Set(
      list.map((p) => {
        const id = target.get(p.id);
        if (!id) throw new ORPCError("BAD_REQUEST", { message: "Pemateri tidak ditemukan" });
        return id;
      }),
    ),
  ];
}

/** Usulan Edit menunggu yang tampil, atas target yang sama, dengan isi yang sama. */
async function findSameProposal(
  tx: Tx,
  target: ReturnType<typeof eq>,
  changes: ProposedChanges,
): Promise<string | null> {
  const [row] = await tx
    .select({ id: editProposals.id })
    .from(editProposals)
    .where(
      and(
        target,
        eq(editProposals.status, "proposed"),
        VISIBLE_EDIT_PROPOSAL,
        sql`${editProposals.changes} = ${JSON.stringify(changes)}::jsonb`,
      ),
    )
    .limit(1);
  return row?.id ?? null;
}

async function save(tx: Tx, data: typeof editProposals.$inferInsert): Promise<string> {
  const [row] = await tx.insert(editProposals).values(data).returning({ id: editProposals.id });
  return row!.id;
}

export const EditProposalSummarySchema = z.object({
  id: z.uuid(),
  target: z.object({ kind: z.enum(["lecture", "place"]), id: z.uuid() }),
  /** Usulan bahwa Kajian sudah tidak ada. */
  discontinue: z.boolean(),
  /** Kolom yang diusulkan berubah: nilai sekarang dan nilai usulan. */
  details: z.array(EditProposalDetailsSchema),
  createdAt: z.iso.datetime({ offset: true }),
});

/**
 * Usulan Edit yang menunggu Konfirmasi untuk sebuah Tempat (beserta semua Kajian-nya)
 * atau satu Kajian, untuk catatan "ada usulan perubahan: …" di samping data lama.
 */
const list = publicProcedure
  .input(z.union([z.object({ placeId: z.uuid() }), z.object({ lectureId: z.uuid() })]))
  .output(z.array(EditProposalSummarySchema))
  .handler(async ({ input, context }) => {
    const target =
      "lectureId" in input
        ? eq(editProposals.lectureId, input.lectureId)
        : or(
            eq(editProposals.placeId, input.placeId),
            and(
              isNull(editProposals.placeId),
              inArray(
                editProposals.lectureId,
                context.db
                  .select({ id: lectures.id })
                  .from(lectures)
                  .where(eq(lectures.placeId, input.placeId)),
              ),
            ),
          );
    const rows = await context.db
      .select()
      .from(editProposals)
      .where(and(target, eq(editProposals.status, "proposed"), VISIBLE_EDIT_PROPOSAL))
      .orderBy(asc(editProposals.createdAt), asc(editProposals.id));
    const summary = await summarizeEditProposal(context.db, rows);
    return rows.flatMap((r) => {
      const compact = summary.get(r.id);
      if (!compact) return [];
      return [
        {
          id: r.id,
          target: compact.target,
          discontinue: compact.discontinue,
          details: compact.detailList,
          createdAt: r.createdAt.toISOString(),
        },
      ];
    });
  });

export const editProposalRouter = { proposeLecture, proposePlace, list };
