import { createHash } from "node:crypto";

import { ORPCError } from "@orpc/server";
import { lectures, places } from "@workspace/db";
import { PLACE_KIND_LABEL } from "@workspace/db/label";
import { addDays, localDate } from "@workspace/schedule";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";

import { lectureWithOccurrences } from "../lecture/occurrences.ts";
import {
  LectureWithOccurrencesSchema,
  DateSchema,
  VisibilityStatusSchema,
} from "../lecture/schema.ts";
import { PlaceSchema } from "../place/router.ts";
import { publicProcedure } from "../procedures.ts";
import {
  VISIBLE_LECTURE_AND_PLACE,
  VISIBLE_LECTURE,
  VISIBLE_PLACE,
  visibilityStatus,
  latLng,
} from "../visibility.ts";
import { speakerName, scheduleText } from "./text.ts";

/** Content of the share preview image (drawn by the API server, see apps/api/src/og). */
export const OgCardSchema = z.object({
  /** "Kajian Rutin", "Kajian", or the Place kind. */
  label: z.string(),
  title: z.string(),
  /** Speakers (Lecture card) or address (Place card). */
  subtitle: z.string().nullable(),
  /** Schedule lines. */
  lines: z.array(z.string()),
  place: z.string(),
  address: z.string().nullable(),
  verified: z.boolean(),
});
export type OgCard = z.infer<typeof OgCardSchema>;

export const OgSchema = z.object({
  /** og:title. */
  title: z.string(),
  /** og:description. */
  description: z.string(),
  /** Hash of the card content: changes when its data changes, so it is used to cache the image. */
  version: z.string(),
  card: OgCardSchema,
});

function og(card: OgCard, title: string, description: string) {
  const version = createHash("sha256").update(JSON.stringify(card)).digest("hex").slice(0, 16);
  return { title, description, version, card };
}

const lectureNotFound = () => new ORPCError("NOT_FOUND", { message: "Kajian tidak ditemukan" });

/** Range of Occurrences shown on the Lecture page: the next four weeks. */
const DAYS_AHEAD = 28;

const lectureProcedure = publicProcedure
  .input(z.object({ id: z.uuid() }))
  .output(
    z.object({
      lecture: LectureWithOccurrencesSchema,
      place: PlaceSchema.omit({ osm: true, commonsRef: true }).extend({
        status: VisibilityStatusSchema,
      }),
      /** Today's date at the Place (by the context clock). */
      today: DateSchema,
      og: OgSchema,
    }),
  )
  .handler(async ({ input, context }) => {
    const [line] = await context.db
      .select({ lecture: lectures, place: places })
      .from(lectures)
      .innerJoin(places, eq(lectures.placeId, places.id))
      .where(and(eq(lectures.id, input.id), VISIBLE_LECTURE_AND_PLACE));
    if (!line) throw lectureNotFound();
    const { lecture: k, place: t } = line;

    const location = latLng(t.location);
    const today = localDate(context.clock.now(), t.timeZone);
    const load = (from: string, until: string) =>
      lectureWithOccurrences(
        context.db,
        [{ lecture: k, place: { ...location, timeZone: t.timeZone } }],
        {
          from,
          until,
        },
      );

    let [detail] =
      k.pattern.kind === "one_off"
        ? await load(k.pattern.date, k.pattern.date)
        : await load(today, addDays(today, DAYS_AHEAD - 1));
    if (!detail && k.pattern.kind !== "one_off") {
      // A 5th week can be rare: show just the next Occurrence.
      const [far] = await load(today, addDays(today, 400));
      detail = far && { ...far, occurrences: far.occurrences.slice(0, 1) };
    }
    if (!detail) throw lectureNotFound();

    const speakers = detail.speakers
      .map((speaker) => speakerName({ honorific: speaker.honorific, name: speaker.name }))
      .join(", ");
    const schedule = scheduleText(k.pattern, k.timing, t.timeZone);
    const card: OgCard = {
      label: k.kind === "recurring" ? "Kajian Rutin" : "Kajian",
      title: k.title,
      subtitle: speakers || k.topic,
      lines: [schedule],
      place: t.name,
      address: t.address,
      verified: k.status === "verified",
    };

    return {
      lecture: detail,
      place: {
        id: t.id,
        kind: t.kind,
        name: t.name,
        address: t.address,
        location,
        timeZone: t.timeZone,
        status: visibilityStatus(t.status),
      },
      today,
      og: og(
        card,
        speakers ? `${k.title} · ${speakers}` : k.title,
        [schedule, [t.name, t.address].filter(Boolean).join(", ")].join(" · "),
      ),
    };
  });

/** Schedule lines on the Place card. More than this are collapsed into "+N kajian lain". */
const PLACE_LINE = 3;

const placeProcedure = publicProcedure
  .input(z.object({ id: z.uuid() }))
  .output(z.object({ og: OgSchema }))
  .handler(async ({ input, context }) => {
    const [t] = await context.db
      .select()
      .from(places)
      .where(and(eq(places.id, input.id), VISIBLE_PLACE));
    if (!t) throw new ORPCError("NOT_FOUND", { message: "Tempat tidak ditemukan" });

    const today = localDate(context.clock.now(), t.timeZone);
    const list = (
      await context.db
        .select()
        .from(lectures)
        .where(and(eq(lectures.placeId, t.id), VISIBLE_LECTURE))
        .orderBy(asc(lectures.title), asc(lectures.id))
    )
      // Past One-off Lectures are left out.
      .filter((lecture) => lecture.pattern.kind !== "one_off" || lecture.pattern.date >= today)
      .toSorted((a, b) => Number(b.status === "verified") - Number(a.status === "verified"));

    const lines = list.map(
      (lecture) =>
        `${lecture.title} · ${scheduleText(lecture.pattern, lecture.timing, t.timeZone)}`,
    );
    const card: OgCard = {
      label: PLACE_KIND_LABEL[t.kind],
      title: t.name,
      subtitle: t.address,
      lines:
        lines.length > PLACE_LINE
          ? [...lines.slice(0, PLACE_LINE - 1), `+${lines.length - PLACE_LINE + 1} kajian lain`]
          : lines,
      place: t.name,
      address: t.address,
      verified: t.status === "verified",
    };
    const description = list.length
      ? [`${list.length} kajian`, t.address].filter(Boolean).join(" · ")
      : "Jadwal sholat dan kajian";
    return { og: og(card, `${t.name} · Jadwal kajian`, description) };
  });

export const shareRouter = { lecture: lectureProcedure, place: placeProcedure };
