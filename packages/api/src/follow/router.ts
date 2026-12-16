import { ORPCError } from "@orpc/server";
import { speakerFollows, placeFollows, speakers, places, type Db } from "@workspace/db";
import { and, asc, count, eq } from "drizzle-orm";
import { z } from "zod";

import { summarizeSpeaker } from "../lecture/occurrences.ts";
import { SpeakerSummarySchema, TimeZoneSchema, VisibilityStatusSchema } from "../lecture/schema.ts";
import { requireLogin } from "../procedures.ts";
import { speakerTarget } from "../speaker/target.ts";
import { VISIBLE_SPEAKER, VISIBLE_PLACE, visibilityStatus } from "../visibility.ts";

const TargetSchema = z.object({ kind: z.enum(["speaker", "place"]), id: z.uuid() });
type Target = z.infer<typeof TargetSchema>;

const FollowStatusSchema = z.object({ followed: z.boolean(), followerCount: z.number().int() });

export const PlaceSummarySchema = z.object({
  id: z.uuid(),
  kind: z.enum(["mosque", "musalla", "building", "open_space"]),
  name: z.string(),
  address: z.string().nullable(),
  timeZone: TimeZoneSchema,
  status: VisibilityStatusSchema,
});

/** Jumlah Pengguna yang mengikuti satu Tempat (dipakai juga oleh `tempat.detail`). */
export async function placeFollowerCount(db: Db, placeId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(placeFollows)
    .where(eq(placeFollows.placeId, placeId));
  return row?.n ?? 0;
}

async function followerCount(db: Db, target: Target): Promise<number> {
  if (target.kind === "place") return placeFollowerCount(db, target.id);
  const [row] = await db
    .select({ n: count() })
    .from(speakerFollows)
    .where(eq(speakerFollows.speakerId, target.id));
  return row?.n ?? 0;
}

/**
 * Target yang tampil ke publik, atau null. Pemateri yang sudah digabung diganti tujuannya,
 * jadi Ikuti lewat link lama tetap sampai.
 */
async function visibleTarget(db: Db, target: Target): Promise<Target | null> {
  if (target.kind === "speaker") {
    const id = await speakerTarget(db, target.id);
    return id ? { kind: "speaker", id } : null;
  }
  const [row] = await db
    .select({ id: places.id })
    .from(places)
    .where(and(eq(places.id, target.id), VISIBLE_PLACE));
  return row ? target : null;
}

/** Ikuti Pemateri atau Tempat. Mengikuti dua kali tidak menambah apa-apa. */
const add = requireLogin
  .input(TargetSchema)
  .output(FollowStatusSchema)
  .handler(async ({ input: requested, context }) => {
    const input = await visibleTarget(context.db, requested);
    if (!input) {
      throw new ORPCError("NOT_FOUND", {
        message: requested.kind === "place" ? "Tempat tidak ditemukan" : "Pemateri tidak ditemukan",
      });
    }
    const userId = context.user.id;
    const createdAt = context.clock.now();
    if (input.kind === "place") {
      await context.db
        .insert(placeFollows)
        .values({ userId, placeId: input.id, createdAt })
        .onConflictDoNothing();
    } else {
      await context.db
        .insert(speakerFollows)
        .values({ userId, speakerId: input.id, createdAt })
        .onConflictDoNothing();
    }
    return { followed: true, followerCount: await followerCount(context.db, input) };
  });

/** Berhenti Ikuti. Tidak error bila memang tidak sedang mengikuti. */
const remove = requireLogin
  .input(TargetSchema)
  .output(FollowStatusSchema)
  .handler(async ({ input: requested, context }) => {
    const input = (await visibleTarget(context.db, requested)) ?? requested;
    const userId = context.user.id;
    if (input.kind === "place") {
      await context.db
        .delete(placeFollows)
        .where(and(eq(placeFollows.userId, userId), eq(placeFollows.placeId, input.id)));
    } else {
      await context.db
        .delete(speakerFollows)
        .where(and(eq(speakerFollows.userId, userId), eq(speakerFollows.speakerId, input.id)));
    }
    return { followed: false, followerCount: await followerCount(context.db, input) };
  });

/** Pemateri dan Tempat yang diikuti Pengguna yang sedang login, urut nama. */
const list = requireLogin
  .output(
    z.object({ speakers: z.array(SpeakerSummarySchema), places: z.array(PlaceSummarySchema) }),
  )
  .handler(async ({ context }) => {
    const userId = context.user.id;
    const speakerRow = await context.db
      .select({ speakers })
      .from(speakerFollows)
      .innerJoin(speakers, eq(speakerFollows.speakerId, speakers.id))
      .where(and(eq(speakerFollows.userId, userId), VISIBLE_SPEAKER))
      .orderBy(asc(speakers.name), asc(speakers.id));
    const placeRow = await context.db
      .select({ place: places })
      .from(placeFollows)
      .innerJoin(places, eq(placeFollows.placeId, places.id))
      .where(and(eq(placeFollows.userId, userId), VISIBLE_PLACE))
      .orderBy(asc(places.name), asc(places.id));
    return {
      speakers: speakerRow.map((r) => summarizeSpeaker(r.speakers)),
      places: placeRow.map(({ place: x }) => ({
        id: x.id,
        kind: x.kind,
        name: x.name,
        address: x.address,
        timeZone: x.timeZone,
        status: visibilityStatus(x.status),
      })),
    };
  });

export const followRouter = { add, remove, list };
